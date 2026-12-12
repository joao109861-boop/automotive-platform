"""Repositório parametrizado para AutoParts Connect (busca sem lead e leads justos)."""

from __future__ import annotations

import json
import urllib.parse
from datetime import UTC, datetime
from typing import Any, Literal, cast
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.autoparts.constants import (
    EXTERNAL_PARTS_PAYMENT_NOTICE,
    NO_LEAD_SEARCH_NOTICE,
    PARTS_CATALOG_FIXTURE,
    PARTS_CATEGORIES,
    extract_parts_search_intent,
)
from app.modules.autoparts.schemas import (
    CompatibilityConfidence,
    PartCondition,
    PartsCategoryRead,
    PartsQuoteCreateRequest,
    PartsQuoteRead,
    PartsQuoteSelectResponse,
    PartsRequestCreateRequest,
    PartsRequestRead,
    PartsSalesReportCreateRequest,
    PartsSalesReportRead,
    PartsSearchItemRead,
    PartsSearchRequest,
    PartsSearchResponse,
    PartsSupplierCreateRequest,
    PartsSupplierDashboardRead,
    PartsSupplierRead,
    SupplierProductCreateRequest,
    SupplierProductRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.marketplace.schemas import CurrencyCode


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class AutoPartsRepository:
    """Orquestra busca de autopeças sem lead, catálogo opcional e leads justos por região."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def ensure_seeded(self) -> None:
        cat_count = self.conn.execute("SELECT COUNT(*) FROM parts_categories").fetchone()
        part_count = self.conn.execute("SELECT COUNT(*) FROM parts_catalog").fetchone()
        if (
            cat_count
            and int(cat_count[0]) >= len(PARTS_CATEGORIES)
            and part_count
            and int(part_count[0]) >= len(PARTS_CATALOG_FIXTURE)
        ):
            return

        now = _utc_now()
        existing_cfgs = {
            str(r[0])
            for r in self.conn.execute("SELECT id FROM vehicle_configurations").fetchall()
        }

        def _seed() -> None:
            for cat in PARTS_CATEGORIES:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO parts_categories (code, name_pt, name_es)
                    VALUES (?, ?, ?)
                    """,
                    (cat["code"], cat["name_pt"], cat["name_es"]),
                )
            for part in PARTS_CATALOG_FIXTURE:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO parts_catalog (
                        id, category_code, canonical_name, oem_code, equivalent_codes_json,
                        reference_price_min_minor, reference_price_max_minor, currency_code,
                        is_authorized_fixture, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        part["id"],
                        part["category_code"],
                        part["canonical_name"],
                        part["oem_code"],
                        json.dumps(list(part["equivalent_codes"])),
                        part["reference_price_min_minor"],
                        part["reference_price_max_minor"],
                        part["currency_code"],
                        now,
                    ),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO parts_oem_references (
                        id, part_catalog_id, code_value, code_type, manufacturer_brand
                    ) VALUES (?, ?, ?, 'oem', ?)
                    """,
                    (
                        f"ref-{part['id']}-oem",
                        part["id"],
                        part["oem_code"],
                        part["manufacturer_brand"],
                    ),
                )
                for idx, eq in enumerate(part["equivalent_codes"]):
                    self.conn.execute(
                        """
                        INSERT OR IGNORE INTO parts_oem_references (
                            id, part_catalog_id, code_value, code_type, manufacturer_brand
                        ) VALUES (?, ?, ?, 'equivalent', ?)
                        """,
                        (
                            f"ref-{part['id']}-eq-{idx}",
                            part["id"],
                            eq,
                            part["manufacturer_brand"],
                        ),
                    )
                cfg_id = (
                    part["configuration_id"]
                    if part["configuration_id"] and part["configuration_id"] in existing_cfgs
                    else None
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO parts_vehicle_compatibility (
                        id, part_catalog_id, configuration_id, make_name, model_name,
                        year_from, year_to, compatibility_confidence, notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"compat-{part['id']}",
                        part["id"],
                        cfg_id,
                        part["make_name"],
                        part["model_name"],
                        part["year_from"],
                        part["year_to"],
                        part["compatibility_confidence"],
                        part["notes"],
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def _has_org_membership(self, organization_id: str, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM memberships
            WHERE organization_id = ? AND user_id = ? AND status = 'active'
            """,
            (organization_id, user_id),
        ).fetchone()
        return row is not None

    def _get_user_supplier_ids(self, user_id: str) -> list[str]:
        rows = self.conn.execute(
            """
            SELECT ps.id
            FROM parts_suppliers ps
            JOIN memberships m ON m.organization_id = ps.organization_id
            WHERE m.user_id = ? AND m.status = 'active' AND ps.is_active = 1
            ORDER BY ps.created_at ASC
            """,
            (user_id,),
        ).fetchall()
        return [str(r[0]) for r in rows]

    def list_categories(self) -> list[PartsCategoryRead]:
        self.ensure_seeded()
        rows = self.conn.execute(
            "SELECT code, name_pt, name_es FROM parts_categories ORDER BY name_pt ASC"
        ).fetchall()
        return [
            PartsCategoryRead(code=str(r[0]), namePt=str(r[1]), nameEs=str(r[2]))
            for r in rows
        ]

    def search_parts(
        self,
        payload: PartsSearchRequest,
        *,
        user_id: str | None,
        ai_paid_calls_enabled: bool,
    ) -> PartsSearchResponse:
        self.ensure_seeded()
        extracted_oem, inferred_cat, symptom_only = extract_parts_search_intent(payload.query)
        q_low = payload.query.strip().lower()
        results: list[PartsSearchItemRead] = []

        cat_rows = self.conn.execute(
            """
            SELECT pc.id, pc.category_code, pc.canonical_name, pc.oem_code,
                   pc.equivalent_codes_json, pc.reference_price_min_minor,
                   pc.reference_price_max_minor, pc.currency_code,
                   pvc.configuration_id, pvc.compatibility_confidence, pvc.notes,
                   pvc.make_name, pvc.model_name
            FROM parts_catalog pc
            LEFT JOIN parts_vehicle_compatibility pvc ON pvc.part_catalog_id = pc.id
            ORDER BY pc.canonical_name ASC
            """
        ).fetchall()

        for r in cat_rows:
            eq_codes = [str(x) for x in json.loads(str(r[4]))]
            haystack = " ".join(
                [
                    str(r[2]),
                    str(r[3]),
                    " ".join(eq_codes),
                    str(r[1]),
                    str(r[11] or ""),
                    str(r[12] or ""),
                ]
            ).lower()
            matched = (
                (extracted_oem and (extracted_oem == str(r[3]) or extracted_oem in eq_codes))
                or (inferred_cat and str(r[1]) == inferred_cat)
                or (payload.configuration_id and str(r[8]) == payload.configuration_id)
                or any(tok in haystack for tok in q_low.split() if len(tok) >= 3)
            )
            if not matched:
                continue
            conf = cast(
                CompatibilityConfidence,
                str(r[9]) if r[9] is not None else "probable_verify_vin",
            )
            if symptom_only:
                conf = "uncertain_needs_details"
            results.append(
                PartsSearchItemRead(
                    partCatalogId=str(r[0]),
                    supplierProductId=None,
                    supplierName=None,
                    categoryCode=str(r[1]),
                    title=str(r[2]),
                    oemCode=str(r[3]),
                    equivalentCodes=eq_codes,
                    manufacturerBrand="Referência Técnica Autorizada",
                    condition="reference",
                    referencePriceMinMinor=int(r[5]) if r[5] is not None else None,
                    referencePriceMaxMinor=int(r[6]) if r[6] is not None else None,
                    currencyCode=cast(CurrencyCode, str(r[7])),
                    compatibilityConfidence=conf,
                    compatibilityNotes=str(r[10] or "Confirmar código OEM ou VIN antes da compra."),
                )
            )

        prod_rows = self.conn.execute(
            """
            SELECT sp.id, sp.part_catalog_id, ps.name, sp.category_code, sp.title,
                   sp.oem_code, sp.equivalent_codes_json, sp.manufacturer_brand,
                   sp.condition, sp.optional_price_minor, sp.currency_code, sp.application_summary
            FROM supplier_products sp
            JOIN parts_suppliers ps ON ps.id = sp.supplier_id
            WHERE sp.is_active = 1 AND ps.is_active = 1
            ORDER BY sp.created_at DESC
            """
        ).fetchall()

        for p in prod_rows:
            eq_codes = [str(x) for x in json.loads(str(p[6]))]
            haystack = " ".join(
                [str(p[4]), str(p[5] or ""), " ".join(eq_codes), str(p[7]), str(p[11])]
            ).lower()
            matched = (
                (extracted_oem and (extracted_oem == str(p[5] or "") or extracted_oem in eq_codes))
                or (inferred_cat and str(p[3]) == inferred_cat)
                or any(tok in haystack for tok in q_low.split() if len(tok) >= 3)
            )
            if not matched:
                continue
            price_minor = int(p[9]) if p[9] is not None else None
            results.append(
                PartsSearchItemRead(
                    partCatalogId=str(p[1]) if p[1] is not None else None,
                    supplierProductId=str(p[0]),
                    supplierName=str(p[2]),
                    categoryCode=str(p[3]),
                    title=str(p[4]),
                    oemCode=str(p[5]) if p[5] is not None else None,
                    equivalentCodes=eq_codes,
                    manufacturerBrand=str(p[7]),
                    condition=str(p[8]),
                    referencePriceMinMinor=price_minor,
                    referencePriceMaxMinor=price_minor,
                    currencyCode=cast(CurrencyCode, str(p[10])),
                    compatibilityConfidence=(
                        "uncertain_needs_details" if symptom_only else "probable_verify_vin"
                    ),
                    compatibilityNotes=str(p[11]),
                )
            )

        compatibility_warning: str | None = None
        clarifying: list[str] = []
        if symptom_only:
            compatibility_warning = (
                "Relato apenas de sintoma sem código OEM: o sistema não afirma diagnóstico "
                "nem garante compatibilidade sem verificação do veículo ou chassi."
            )
            clarifying.extend(
                [
                    "Informe o código OEM da peça ou o ano/modelo/motorização exata.",
                    (
                        "Confirme em oficina se o ruído/sintoma vem da peça buscada "
                        "antes de encomendar."
                    ),
                ]
            )
        elif not extracted_oem and not payload.configuration_id:
            compatibility_warning = (
                "Compatibilidade sujeita à conferência de código OEM ou VIN/chassi antes da compra."
            )

        paid_blocked = not ai_paid_calls_enabled
        now = _utc_now()

        def _log_search() -> None:
            self.conn.execute(
                """
                INSERT INTO parts_search_events (
                    id, user_id, input_mode, raw_query, extracted_oem_code,
                    configuration_id, result_count, paid_call_blocked, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    user_id,
                    payload.input_mode,
                    payload.query.strip(),
                    extracted_oem,
                    payload.configuration_id,
                    len(results),
                    1 if paid_blocked else 0,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_log_search)

        return PartsSearchResponse(
            query=payload.query,
            inputMode=payload.input_mode,
            extractedOemCode=extracted_oem,
            inferredCategory=inferred_cat,
            leadGenerated=False,
            paidCallBlocked=paid_blocked,
            compatibilityWarning=compatibility_warning,
            clarifyingQuestions=clarifying,
            noLeadNotice=NO_LEAD_SEARCH_NOTICE,
            results=results,
        )

    def register_supplier(
        self, user_id: str, payload: PartsSupplierCreateRequest
    ) -> PartsSupplierRead:
        self.ensure_seeded()
        org = self.conn.execute(
            "SELECT org_type FROM organizations WHERE id = ?",
            (payload.organization_id,),
        ).fetchone()
        if org is None:
            raise ResourceNotFoundError("Organização não encontrada.")
        if str(org[0]) != "parts_supplier":
            raise PermissionDeniedError("Organização precisa ser do tipo parts_supplier.")
        if not self._has_org_membership(payload.organization_id, user_id):
            raise PermissionDeniedError("Sem vínculo ativo na organização parts_supplier.")

        existing = self.conn.execute(
            "SELECT id FROM parts_suppliers WHERE organization_id = ?",
            (payload.organization_id,),
        ).fetchone()
        if existing is not None:
            raise BusinessRuleError("Esta organização já possui fornecedor cadastrado.")

        sup_id = str(uuid4())
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO parts_suppliers (
                    id, organization_id, owner_user_id, name, country_code, city,
                    region_label, delivery_modes_json, modular_subscription_status,
                    has_optional_catalog, is_active, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active_sandbox', 0, 1, ?, ?)
                """,
                (
                    sup_id,
                    payload.organization_id,
                    user_id,
                    payload.name.strip(),
                    payload.country_code,
                    payload.city.strip(),
                    payload.region_label.strip(),
                    json.dumps(payload.delivery_modes),
                    now,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO supplier_locations (
                    id, supplier_id, country_code, city, region_label, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    sup_id,
                    payload.country_code,
                    payload.city.strip(),
                    payload.region_label.strip(),
                    now,
                ),
            )
            makes = payload.specialized_makes or [None]
            cats = payload.category_codes
            for cat in cats:
                for mk in makes:
                    self.conn.execute(
                        """
                        INSERT INTO supplier_specializations (
                            id, supplier_id, make_name, model_name, category_code,
                            part_type, created_at
                        ) VALUES (?, ?, ?, NULL, ?, 'all', ?)
                        """,
                        (str(uuid4()), sup_id, mk, cat, now),
                    )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return self._read_supplier(sup_id)

    def _read_supplier(self, supplier_id: str) -> PartsSupplierRead:
        row = self.conn.execute(
            """
            SELECT id, organization_id, name, country_code, city, region_label,
                   delivery_modes_json, has_optional_catalog, modular_subscription_status
            FROM parts_suppliers WHERE id = ?
            """,
            (supplier_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Fornecedor de autopeças não encontrado.")
        specs = self.conn.execute(
            "SELECT DISTINCT category_code, make_name FROM supplier_specializations "
            "WHERE supplier_id = ?",
            (supplier_id,),
        ).fetchall()
        return PartsSupplierRead(
            id=str(row[0]),
            organizationId=str(row[1]),
            name=str(row[2]),
            countryCode=str(row[3]),
            city=str(row[4]),
            regionLabel=str(row[5]),
            deliveryModes=[str(x) for x in json.loads(str(row[6]))],
            categoryCodes=sorted({str(s[0]) for s in specs}),
            specializedMakes=sorted({str(s[1]) for s in specs if s[1] is not None}),
            hasOptionalCatalog=bool(row[7]),
            modularSubscriptionStatus=str(row[8]),
            publicReviewsDisabled=True,
            inventoryTrackingDisabled=True,
        )

    def list_suppliers(
        self,
        *,
        country_code: str | None = None,
        city: str | None = None,
        category_code: str | None = None,
    ) -> list[PartsSupplierRead]:
        self.ensure_seeded()
        rows = self.conn.execute(
            "SELECT id FROM parts_suppliers WHERE is_active = 1 ORDER BY created_at DESC"
        ).fetchall()
        out: list[PartsSupplierRead] = []
        for r in rows:
            sup = self._read_supplier(str(r[0]))
            if country_code and sup.country_code != country_code:
                continue
            if city and city.strip().lower() not in sup.city.lower():
                continue
            if category_code and sup.category_codes and category_code not in sup.category_codes:
                continue
            out.append(sup)
        return out

    def add_supplier_product(
        self, supplier_id: str, user_id: str, payload: SupplierProductCreateRequest
    ) -> SupplierProductRead:
        self.ensure_seeded()
        if supplier_id not in self._get_user_supplier_ids(user_id):
            raise PermissionDeniedError("Sem vínculo ativo com o fornecedor informado.")
        prod_id = str(uuid4())
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO supplier_products (
                    id, supplier_id, category_code, part_catalog_id, title,
                    manufacturer_brand, oem_code, equivalent_codes_json,
                    application_summary, condition, optional_price_minor,
                    currency_code, warranty_days, description, is_active, created_at
                ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    prod_id,
                    supplier_id,
                    payload.category_code,
                    payload.title.strip(),
                    payload.manufacturer_brand.strip(),
                    payload.oem_code.strip() if payload.oem_code else None,
                    json.dumps(payload.equivalent_codes),
                    payload.application_summary.strip(),
                    payload.condition,
                    payload.optional_price_minor,
                    payload.currency_code,
                    payload.warranty_days,
                    payload.description.strip() if payload.description else None,
                    now,
                ),
            )
            self.conn.execute(
                "UPDATE parts_suppliers SET has_optional_catalog = 1, updated_at = ? WHERE id = ?",
                (now, supplier_id),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return SupplierProductRead(
            id=prod_id,
            supplierId=supplier_id,
            categoryCode=payload.category_code,
            title=payload.title.strip(),
            manufacturerBrand=payload.manufacturer_brand.strip(),
            oemCode=payload.oem_code.strip() if payload.oem_code else None,
            condition=payload.condition,
            optionalPriceMinor=payload.optional_price_minor,
            currencyCode=payload.currency_code,
            warrantyDays=payload.warranty_days,
            inventoryNote="Catálogo informativo sem controle de estoque/quantidade.",
        )

    def create_parts_request(
        self, user_id: str, payload: PartsRequestCreateRequest
    ) -> PartsRequestRead:
        self.ensure_seeded()
        if not payload.authorized_distribution:
            raise BusinessRuleError(
                "É obrigatória a autorização explícita do usuário para distribuir o lead."
            )

        existing = self.conn.execute(
            "SELECT id, requester_user_id FROM parts_requests WHERE idempotency_key = ?",
            (payload.idempotency_key,),
        ).fetchone()
        if existing is not None:
            if str(existing[1]) != user_id:
                raise PermissionDeniedError("Idempotency key belongs to another user.")
            return self._read_parts_request(str(existing[0]))

        # Distribui para TODOS ativos e compatíveis (país + cidade + categoria/amplo),
        # sem prioridade de plano e incluindo explicitamente fornecedores SEM catálogo opcional.
        eligible_rows = self.conn.execute(
            """
            SELECT DISTINCT ps.id, ps.owner_user_id
            FROM parts_suppliers ps
            WHERE ps.is_active = 1
              AND ps.country_code = ?
              AND (
                LOWER(ps.city) = LOWER(?)
                OR EXISTS (
                  SELECT 1 FROM supplier_locations sl
                  WHERE sl.supplier_id = ps.id
                    AND sl.country_code = ?
                    AND LOWER(sl.city) = LOWER(?)
                )
              )
              AND (
                NOT EXISTS (
                  SELECT 1 FROM supplier_specializations ss WHERE ss.supplier_id = ps.id
                )
                OR EXISTS (
                  SELECT 1 FROM supplier_specializations ss
                  WHERE ss.supplier_id = ps.id AND ss.category_code = ?
                )
              )
            """,
            (
                payload.country_code,
                payload.city.strip(),
                payload.country_code,
                payload.city.strip(),
                payload.category_code,
            ),
        ).fetchall()

        req_id = str(uuid4())
        now = _utc_now()
        compat_status = (
            "confirmed_oem"
            if payload.oem_code and payload.oem_code.strip()
            else "probable_verify_vin"
        )

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO parts_requests (
                    id, requester_user_id, vehicle_id, configuration_id, category_code,
                    part_query, oem_code, vehicle_summary, country_code, city,
                    preferred_part_type, compatibility_status, authorized_distribution,
                    idempotency_key, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'open', ?, ?)
                """,
                (
                    req_id,
                    user_id,
                    payload.vehicle_id,
                    payload.configuration_id,
                    payload.category_code,
                    payload.part_query.strip(),
                    payload.oem_code.strip() if payload.oem_code else None,
                    payload.vehicle_summary.strip(),
                    payload.country_code,
                    payload.city.strip(),
                    payload.preferred_part_type,
                    compat_status,
                    payload.idempotency_key,
                    now,
                    now,
                ),
            )
            for sup_id_row in eligible_rows:
                sup_id = str(sup_id_row[0])
                sup_owner = str(sup_id_row[1])
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO parts_leads (
                        id, parts_request_id, supplier_id, delivery_status, delivered_at, viewed_at
                    ) VALUES (?, ?, ?, 'delivered', ?, NULL)
                    """,
                    (str(uuid4()), req_id, sup_id, now),
                )
                self.conn.execute(
                    """
                    INSERT INTO notifications (
                        id, user_id, category, title, body, entity_type, entity_id,
                        is_read, created_at
                    ) VALUES (?, ?, 'parts_lead_delivered', ?, ?, 'parts_request', ?, 0, ?)
                    """,
                    (
                        str(uuid4()),
                        sup_owner,
                        "Nova solicitação de autopeça na sua região",
                        f"Solicitação: '{payload.part_query.strip()}' ({payload.city.strip()}).",
                        req_id,
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return self._read_parts_request(req_id)

    def _read_quotes_for_request(self, request_id: str) -> list[PartsQuoteRead]:
        rows = self.conn.execute(
            """
            SELECT pq.id, pq.parts_request_id, pq.supplier_id, ps.name,
                   pq.total_price_minor, pq.currency_code, pq.manufacturer_brand,
                   pq.condition, pq.oem_code_confirmed, pq.delivery_days,
                   pq.warranty_days, pq.availability_confirmed_in_quote,
                   pq.notes, pq.status, pq.payment_notice, pq.created_at
            FROM parts_quotes pq
            JOIN parts_suppliers ps ON ps.id = pq.supplier_id
            WHERE pq.parts_request_id = ?
            ORDER BY pq.total_price_minor ASC, pq.created_at ASC
            """,
            (request_id,),
        ).fetchall()
        return [
            PartsQuoteRead(
                id=str(r[0]),
                partsRequestId=str(r[1]),
                supplierId=str(r[2]),
                supplierName=str(r[3]),
                totalPriceMinor=int(r[4]),
                currencyCode=cast(CurrencyCode, str(r[5])),
                manufacturerBrand=str(r[6]),
                condition=cast(PartCondition, str(r[7])),
                oemCodeConfirmed=str(r[8]) if r[8] is not None else None,
                deliveryDays=int(r[9]),
                warrantyDays=int(r[10]),
                availabilityConfirmedInQuote=bool(r[11]),
                notes=str(r[12]) if r[12] is not None else None,
                status=str(r[13]),
                paymentNotice=str(r[14]),
                createdAt=str(r[15]),
            )
            for r in rows
        ]

    def _read_parts_request(self, request_id: str) -> PartsRequestRead:
        r = self.conn.execute(
            """
            SELECT id, category_code, part_query, oem_code, vehicle_summary,
                   country_code, city, compatibility_status, status, created_at
            FROM parts_requests WHERE id = ?
            """,
            (request_id,),
        ).fetchone()
        if r is None:
            raise ResourceNotFoundError("Solicitação de peça não encontrada.")
        lead_cnt = self.conn.execute(
            "SELECT COUNT(*) FROM parts_leads WHERE parts_request_id = ?",
            (request_id,),
        ).fetchone()
        return PartsRequestRead(
            id=str(r[0]),
            categoryCode=str(r[1]),
            partQuery=str(r[2]),
            oemCode=str(r[3]) if r[3] is not None else None,
            vehicleSummary=str(r[4]),
            countryCode=str(r[5]),
            city=str(r[6]),
            compatibilityStatus=str(r[7]),
            status=str(r[8]),
            deliveredLeadCount=int(lead_cnt[0]) if lead_cnt else 0,
            quotes=self._read_quotes_for_request(str(r[0])),
            createdAt=str(r[9]),
        )

    def list_parts_requests(
        self, user_id: str, *, scope: Literal["mine", "supplier"] = "mine"
    ) -> list[PartsRequestRead]:
        if scope == "supplier":
            sup_ids = self._get_user_supplier_ids(user_id)
            if not sup_ids:
                raise PermissionDeniedError(
                    "Caixa de leads restrita a fornecedores de autopeças ativos."
                )
            placeholders = ",".join("?" for _ in sup_ids)
            rows = self.conn.execute(
                f"""
                SELECT DISTINCT pr.id
                FROM parts_requests pr
                JOIN parts_leads pl ON pl.parts_request_id = pr.id
                WHERE pl.supplier_id IN ({placeholders})
                ORDER BY pr.created_at DESC
                """,
                tuple(sup_ids),
            ).fetchall()
        else:
            rows = self.conn.execute(
                """
                SELECT id FROM parts_requests
                WHERE requester_user_id = ?
                ORDER BY created_at DESC
                """,
                (user_id,),
            ).fetchall()
        return [self._read_parts_request(str(r[0])) for r in rows]

    def submit_parts_quote(
        self, request_id: str, user_id: str, payload: PartsQuoteCreateRequest
    ) -> PartsQuoteRead:
        if payload.supplier_id not in self._get_user_supplier_ids(user_id):
            raise PermissionDeniedError("Sem vínculo ativo no fornecedor informado.")
        lead_row = self.conn.execute(
            """
            SELECT id FROM parts_leads
            WHERE parts_request_id = ? AND supplier_id = ?
            """,
            (request_id, payload.supplier_id),
        ).fetchone()
        if lead_row is None:
            raise PermissionDeniedError(
                "Fornecedor não recebeu este lead compatível na distribuição regional."
            )
        req_row = self.conn.execute(
            "SELECT requester_user_id, part_query FROM parts_requests WHERE id = ?",
            (request_id,),
        ).fetchone()
        if req_row is None:
            raise ResourceNotFoundError("Solicitação de peça não encontrada.")

        quote_id = str(uuid4())
        lead_id = str(lead_row[0])
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO parts_quotes (
                    id, parts_lead_id, parts_request_id, supplier_id, responder_user_id,
                    total_price_minor, currency_code, manufacturer_brand, condition,
                    oem_code_confirmed, delivery_days, warranty_days,
                    availability_confirmed_in_quote, notes, status, payment_notice,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'submitted', ?, ?, ?)
                """,
                (
                    quote_id,
                    lead_id,
                    request_id,
                    payload.supplier_id,
                    user_id,
                    payload.total_price_minor,
                    payload.currency_code,
                    payload.manufacturer_brand.strip(),
                    payload.condition,
                    payload.oem_code_confirmed.strip() if payload.oem_code_confirmed else None,
                    payload.delivery_days,
                    payload.warranty_days,
                    payload.notes.strip() if payload.notes else None,
                    EXTERNAL_PARTS_PAYMENT_NOTICE,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                "UPDATE parts_leads SET delivery_status = 'quoted', viewed_at = ? WHERE id = ?",
                (now, lead_id),
            )
            self.conn.execute(
                "UPDATE parts_requests SET status = 'quoted', updated_at = ? WHERE id = ?",
                (now, request_id),
            )
            self.conn.execute(
                """
                INSERT INTO notifications (
                    id, user_id, category, title, body, entity_type, entity_id,
                    is_read, created_at
                ) VALUES (?, ?, 'parts_quote_received', ?, ?, 'parts_request', ?, 0, ?)
                """,
                (
                    str(uuid4()),
                    str(req_row[0]),
                    "Nova proposta de autopeça recebida",
                    f"Proposta enviada para '{str(req_row[1])}'.",
                    request_id,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        for q in self._read_quotes_for_request(request_id):
            if q.id == quote_id:
                return q
        raise ResourceNotFoundError("Proposta de autopeça não encontrada.")

    def select_parts_quote(self, quote_id: str, user_id: str) -> PartsQuoteSelectResponse:
        qrow = self.conn.execute(
            """
            SELECT pq.id, pq.parts_request_id, pq.supplier_id, ps.name,
                   pr.requester_user_id, pr.part_query
            FROM parts_quotes pq
            JOIN parts_requests pr ON pr.id = pq.parts_request_id
            JOIN parts_suppliers ps ON ps.id = pq.supplier_id
            WHERE pq.id = ?
            """,
            (quote_id,),
        ).fetchone()
        if qrow is None:
            raise ResourceNotFoundError("Proposta não encontrada.")
        if str(qrow[4]) != user_id:
            raise PermissionDeniedError("Apenas o solicitante pode escolher a proposta.")
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                "UPDATE parts_quotes SET status = 'selected', updated_at = ? WHERE id = ?",
                (now, quote_id),
            )
            self.conn.execute(
                """
                UPDATE parts_quotes SET status = 'archived', updated_at = ?
                WHERE parts_request_id = ? AND id != ?
                """,
                (now, str(qrow[1]), quote_id),
            )
            self.conn.execute(
                "UPDATE parts_requests SET status = 'selected', updated_at = ? WHERE id = ?",
                (now, str(qrow[1])),
            )
            self.conn.execute(
                """
                INSERT INTO outbox_events (
                    id, channel, recipient_user_id, payload_json, status, created_at
                ) VALUES (?, 'whatsapp_link_click', ?, ?, 'sandbox_logged', ?)
                """,
                (
                    str(uuid4()),
                    user_id,
                    json.dumps({"partsQuoteId": quote_id, "supplierId": str(qrow[2])}),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        msg = (
            f"Olá {str(qrow[3])}, selecionei a proposta ({quote_id[:8]}) "
            f"para '{str(qrow[5])}'."
        )
        return PartsQuoteSelectResponse(
            quoteId=quote_id,
            status="selected",
            whatsappUrl=f"https://wa.me/?text={urllib.parse.quote(msg)}",
            paymentNotice=EXTERNAL_PARTS_PAYMENT_NOTICE,
        )

    def create_sales_report(
        self, user_id: str, payload: PartsSalesReportCreateRequest
    ) -> PartsSalesReportRead:
        if payload.supplier_id not in self._get_user_supplier_ids(user_id):
            raise PermissionDeniedError("Sem vínculo ativo com o fornecedor informado.")
        rep_id = str(uuid4())
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO parts_sales_reports (
                    id, parts_request_id, parts_quote_id, supplier_id,
                    reported_by_user_id, declared_amount_minor, currency_code,
                    evidence_status, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'declared_by_partner', ?, ?)
                """,
                (
                    rep_id,
                    payload.parts_request_id,
                    payload.parts_quote_id,
                    payload.supplier_id,
                    user_id,
                    payload.declared_amount_minor,
                    payload.currency_code,
                    payload.notes.strip() if payload.notes else None,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return PartsSalesReportRead(
            id=rep_id,
            partsRequestId=payload.parts_request_id,
            supplierId=payload.supplier_id,
            declaredAmountMinor=payload.declared_amount_minor,
            currencyCode=payload.currency_code,
            evidenceStatus="declared_by_partner",
            createdAt=now,
        )

    def get_supplier_dashboard(self, user_id: str) -> PartsSupplierDashboardRead:
        sup_ids = self._get_user_supplier_ids(user_id)
        if not sup_ids:
            raise PermissionDeniedError("Painel restrito a fornecedores de autopeças ativos.")
        sup_id = sup_ids[0]
        sup = self._read_supplier(sup_id)
        leads_row = self.conn.execute(
            """
            SELECT COUNT(*),
                   SUM(CASE WHEN delivery_status = 'delivered' THEN 1 ELSE 0 END)
            FROM parts_leads WHERE supplier_id = ?
            """,
            (sup_id,),
        ).fetchone()
        quotes_row = self.conn.execute(
            "SELECT COUNT(*), AVG(total_price_minor) FROM parts_quotes WHERE supplier_id = ?",
            (sup_id,),
        ).fetchone()
        sales_row = self.conn.execute(
            "SELECT COUNT(*) FROM parts_sales_reports WHERE supplier_id = ?",
            (sup_id,),
        ).fetchone()

        leads_total = int(leads_row[0]) if leads_row else 0
        leads_pending = int(leads_row[1] or 0) if leads_row else 0
        quotes_total = int(quotes_row[0]) if quotes_row else 0
        avg_ticket = int(quotes_row[1]) if quotes_row and quotes_row[1] is not None else None
        sales_total = int(sales_row[0]) if sales_row else 0
        conv_pct = round((sales_total / leads_total) * 100) if leads_total > 0 else 0

        return PartsSupplierDashboardRead(
            supplier=sup,
            leadsReceived=leads_total,
            leadsPending=leads_pending,
            quotesSubmitted=quotes_total,
            declaredSalesCount=sales_total,
            conversionRatePct=conv_pct,
            averageTicketMinor=avg_ticket,
        )
