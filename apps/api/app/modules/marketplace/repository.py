"""Repositório SQL parametrizado do Marketplace / AutoMarket (Etapa 06)."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.autopassport.capture import AutoPassportCaptureService
from app.modules.autostudio.repository import AutoStudioRepository
from app.modules.autostudio.schemas import DamageMarkerPoint
from app.modules.autostudio.storage import MediaStorage
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.marketplace.constants import LISTING_PACKAGES, SANDBOX_PRICING_NOTICE
from app.modules.marketplace.intent_parser import parse_buyer_intent
from app.modules.marketplace.schemas import (
    ComparedItemRead,
    CompareRequest,
    CompareResponse,
    FavoriteCreateRequest,
    FavoriteRead,
    FinancingSimulationRequest,
    FinancingSimulationResponse,
    ListingDetailRead,
    ListingPackageRead,
    ListingPublishRequest,
    ListingSellerBadgeRead,
    ListingStatusUpdateRequest,
    ListingSummaryRead,
    MyListingsResponse,
    PublicListingMediaRead,
    SavedSearchCreateRequest,
    SavedSearchRead,
    SearchIntentExtractedRead,
    SearchIntentRequest,
    SearchIntentResponse,
    TcoCalculationRequest,
)
from app.modules.marketplace.scoring import (
    MatchCriteria,
    calculate_tco,
    calculate_vehicle_match_score,
)
from app.modules.org_hierarchy.repository import haversine_km
from app.modules.qr_sellers.constants import generate_public_listing_id, generate_share_token
from app.modules.vehicle_master.repository import VehicleMasterRepository
from app.modules.vehicle_master.schemas import SpecificationProvenanceRead
from app.modules.verifications.repository import VerificationsRepository
from app.modules.verifications.schemas import ListingEventCreateRequest


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", text.strip().lower()).strip("-")
    return cleaned[:64] or "listing"


class MarketplaceRepository:
    """Orquestra publicação controlada, busca/Match Score, TCO, comparador e favoritos."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn
        self.storage = MediaStorage(conn)

    def ensure_packages_seeded(self) -> None:
        row = self.conn.execute("SELECT COUNT(*) FROM listing_packages").fetchone()
        if row and int(row[0]) >= len(LISTING_PACKAGES):
            return

        now = _utc_now()

        def _seed() -> None:
            for pkg in LISTING_PACKAGES:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO listing_packages (
                        id, code, seller_scope, name_pt, name_es,
                        duration_days, is_sandbox, is_active, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        pkg["id"],
                        pkg["code"],
                        pkg["seller_scope"],
                        pkg["name_pt"],
                        pkg["name_es"],
                        int(pkg["duration_days"]),
                        1 if pkg["is_sandbox"] else 0,
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def list_packages(self) -> list[ListingPackageRead]:
        self.ensure_packages_seeded()
        rows = self.conn.execute(
            """
            SELECT id, code, seller_scope, name_pt, name_es, duration_days, is_sandbox
            FROM listing_packages
            WHERE is_active = 1
            ORDER BY duration_days ASC, rowid ASC
            """
        ).fetchall()
        return [
            ListingPackageRead(
                id=str(r[0]),
                code=str(r[1]),
                sellerScope=str(r[2]),
                namePt=str(r[3]),
                nameEs=str(r[4]),
                durationDays=int(r[5]),
                isSandbox=bool(r[6]),
                pricingNotice=SANDBOX_PRICING_NOTICE,
            )
            for r in rows
        ]

    def _resolve_seller_profile_type(
        self, user_id: str, organization_id: str | None
    ) -> str:
        if organization_id:
            org_row = self.conn.execute(
                "SELECT org_type FROM organizations WHERE id = ?",
                (organization_id,),
            ).fetchone()
            if org_row:
                return str(org_row[0])

        prof_rows = self.conn.execute(
            "SELECT profile_type FROM profiles WHERE user_id = ? AND status = 'active'",
            (user_id,),
        ).fetchall()
        active_types = {str(r[0]) for r in prof_rows}
        for preferred in ("dealer", "independent_pro", "private_seller"):
            if preferred in active_types:
                return preferred
        return "private_seller"

    def publish_draft(self, user_id: str, payload: ListingPublishRequest) -> ListingDetailRead:
        self.ensure_packages_seeded()
        draft = AutoStudioRepository(self.conn)._assert_draft_access(payload.draft_id, user_id)

        existing_pub = self.conn.execute(
            """
            SELECT listing_id, actor_user_id FROM listing_publications WHERE idempotency_key = ?
            """,
            (payload.idempotency_key,),
        ).fetchone()
        if existing_pub is not None:
            if str(existing_pub[1]) != user_id:
                raise PermissionDeniedError("Idempotency key belongs to another user.")
            return self.get_listing_detail(str(existing_pub[0]))

        existing_listing = self.conn.execute(
            "SELECT id FROM listings WHERE draft_id = ?",
            (payload.draft_id,),
        ).fetchone()
        if existing_listing is not None:
            return self.get_listing_detail(str(existing_listing[0]))

        draft_status = str(draft[5])
        if draft_status != "ready":
            raise BusinessRuleError(
                "Only AutoStudio drafts in 'ready' state can be published to the Marketplace."
            )

        open_cases = self.conn.execute(
            """
            SELECT COUNT(*) FROM moderation_cases
            WHERE draft_id = ? AND status IN ('open', 'split_suggested', 'rejected')
            """,
            (payload.draft_id,),
        ).fetchone()
        if open_cases and int(open_cases[0]) > 0:
            raise BusinessRuleError("Resolve all moderation cases before publishing.")

        approved_versions = self.conn.execute(
            """
            SELECT v.id, v.is_virtual_environment, v.plate_anonymized, a.capture_step_code
            FROM media_versions v
            JOIN media_assets a ON a.id = v.media_asset_id
            LEFT JOIN photo_capture_steps pcs ON pcs.code = a.capture_step_code
            WHERE a.draft_id = ?
              AND v.version_kind != 'original_private'
              AND v.storage_scope = 'public_approved'
              AND v.approval_status = 'approved'
            ORDER BY CASE WHEN a.capture_step_code = 'damages' THEN 1 ELSE 0 END ASC,
                     v.is_virtual_environment DESC,
                     COALESCE(pcs.sort_order, 999) ASC,
                     v.created_at ASC
            """,
            (payload.draft_id,),
        ).fetchall()
        if not approved_versions:
            raise BusinessRuleError(
                "At least one approved public image version (non-private) is required."
            )

        draft_cond_row = self.conn.execute(
            """
            SELECT no_damages_declared, front_tires_condition, rear_tires_condition
            FROM listing_drafts WHERE id = ?
            """,
            (payload.draft_id,),
        ).fetchone()
        has_damage_photo = any(str(v[3] or "") == "damages" for v in approved_versions)
        final_no_damages = (
            False
            if has_damage_photo
            else (
                bool(payload.no_damages_declared)
                if payload.no_damages_declared is not None
                else (bool(draft_cond_row[0]) if draft_cond_row else False)
            )
        )
        final_front_tires = (
            payload.front_tires_condition
            if "front_tires_condition" in payload.model_fields_set
            else (
                str(draft_cond_row[1])
                if draft_cond_row and draft_cond_row[1] is not None
                else None
            )
        )
        final_rear_tires = (
            payload.rear_tires_condition
            if "rear_tires_condition" in payload.model_fields_set
            else (
                str(draft_cond_row[2])
                if draft_cond_row and draft_cond_row[2] is not None
                else None
            )
        )

        if not payload.terms_accepted:
            raise BusinessRuleError(
                "É obrigatório aceitar os Termos de Publicação para concluir e publicar o anúncio."
            )

        veh_row = self.conn.execute(
            """
            SELECT id, configuration_id, organization_id, status, current_odometer_km
            FROM vehicles WHERE id = ?
            """,
            (str(draft[1]),),
        ).fetchone()
        if veh_row is None:
            raise ResourceNotFoundError("Physical vehicle not found.")

        if str(veh_row[3] or "") != "registered":
            raise BusinessRuleError(
                "Informe e valide o VIN / Chassi na etapa de Identificação "
                "antes de concluir e publicar o anúncio."
            )

        ident_row = self.conn.execute(
            """
            SELECT id FROM vehicle_identifiers
            WHERE vehicle_id = ? AND validation_status IN ('valid_iso17', 'valid_non_standard')
            LIMIT 1
            """,
            (str(draft[1]),),
        ).fetchone()
        if ident_row is None:
            raise BusinessRuleError(
                "Informe e valide o VIN / Chassi do veículo "
                "antes de concluir e publicar o anúncio."
            )

        # D12: nunca herdar organization_id de outro proprietário do veículo canônico
        org_id = str(draft[3]) if draft[3] is not None else None
        seller_profile_type = self._resolve_seller_profile_type(user_id, org_id)
        if org_id is None and seller_profile_type == "dealer":
            org_mem_row = self.conn.execute(
                """
                SELECT m.organization_id
                FROM memberships m
                JOIN organizations o ON o.id = m.organization_id
                WHERE m.user_id = ? AND m.status = 'active' AND o.org_type = 'dealer'
                ORDER BY o.created_at ASC
                LIMIT 1
                """,
                (user_id,),
            ).fetchone()
            if org_mem_row is not None:
                org_id = str(org_mem_row[0])
        approx_location = seller_profile_type == "private_seller"

        now_dt = datetime.now(UTC)
        now = now_dt.isoformat().replace("+00:00", "Z")

        if seller_profile_type in ("independent_pro", "dealer"):
            sub_rows = self.conn.execute(
                """
                SELECT s.status, s.expires_at, p.unlimited_listings
                FROM subscriptions s
                JOIN plans p ON p.code = s.plan_code
                WHERE s.user_id = ? OR (? IS NOT NULL AND s.organization_id = ?)
                ORDER BY s.created_at DESC
                """,
                (user_id, org_id, org_id),
            ).fetchall()
            if sub_rows:
                has_active_sub = any(
                    str(sr[0]) == "active" and str(sr[1]) > now for sr in sub_rows
                )
                if not has_active_sub:
                    raise BusinessRuleError(
                        "Assinatura comercial vencida ou inativa: "
                        "renove seu plano sandbox antes de publicar."
                    )

        validated_order_id: str | None = None
        package_code_to_use = payload.package_code
        if payload.publication_order_id:
            order_row = self.conn.execute(
                """
                SELECT id, user_id, package_code, status
                FROM publication_orders
                WHERE id = ?
                """,
                (payload.publication_order_id,),
            ).fetchone()
            if order_row is None:
                raise ResourceNotFoundError("Ordem de publicação não encontrada.")
            if str(order_row[1]) != user_id:
                raise PermissionDeniedError("Ordem de publicação pertence a outro usuário.")
            if str(order_row[3]) != "paid_sandbox":
                raise BusinessRuleError(
                    "Ordem de publicação precisa estar em status paid_sandbox e não consumida."
                )
            validated_order_id = str(order_row[0])
            package_code_to_use = str(order_row[2])

        pkg_row = self.conn.execute(
            "SELECT id, duration_days, is_sandbox FROM listing_packages "
            "WHERE code = ? AND is_active = 1",
            (package_code_to_use,),
        ).fetchone()
        if pkg_row is None:
            raise BusinessRuleError("Selected sandbox listing package is invalid or inactive.")

        if seller_profile_type == "private_seller" and validated_order_id is None:
            active_priv_row = self.conn.execute(
                """
                SELECT COUNT(*) FROM listings
                WHERE owner_user_id = ? AND seller_profile_type = 'private_seller'
                  AND status = 'published'
                """,
                (user_id,),
            ).fetchone()
            active_priv_count = int(active_priv_row[0]) if active_priv_row else 0
            if active_priv_count >= 1:
                raise BusinessRuleError(
                    "Limite de 1 anúncio ativo gratuito atingido para conta Particular. "
                    "Encerre ou marque como vendido o anúncio atual, adquira um pacote avulso "
                    "para anúncio adicional ou ative um perfil profissional."
                )

        branch_id = payload.branch_id
        responsible_seller_id = payload.responsible_seller_id
        backup_seller_id = payload.backup_seller_id
        if org_id is not None:
            if branch_id is not None:
                br_row = self.conn.execute(
                    "SELECT id FROM branches WHERE id = ? AND organization_id = ?",
                    (branch_id, org_id),
                ).fetchone()
                if br_row is None:
                    raise BusinessRuleError("Filial selecionada não pertence à loja do anúncio.")
            else:
                hq_row = self.conn.execute(
                    """
                    SELECT id FROM branches WHERE organization_id = ?
                    ORDER BY is_headquarters DESC, created_at ASC LIMIT 1
                    """,
                    (org_id,),
                ).fetchone()
                branch_id = str(hq_row[0]) if hq_row else None

            if responsible_seller_id is None:
                org_def_row = self.conn.execute(
                    "SELECT default_seller_id FROM organizations WHERE id = ?",
                    (org_id,),
                ).fetchone()
                if org_def_row and org_def_row[0] is not None:
                    responsible_seller_id = str(org_def_row[0])

            for label, sid in (
                ("Vendedor responsável", responsible_seller_id),
                ("Vendedor substituto", backup_seller_id),
            ):
                if sid is None:
                    continue
                s_row = self.conn.execute(
                    "SELECT organization_id, status FROM store_sellers WHERE id = ?",
                    (sid,),
                ).fetchone()
                if s_row is None:
                    raise ResourceNotFoundError(f"{label} não encontrado.")
                if str(s_row[0]) != org_id:
                    raise PermissionDeniedError(
                        f"{label} pertence a outra loja e não pode ser vinculado."
                    )
                if str(s_row[1]) != "active":
                    raise BusinessRuleError(
                        f"{label} está inativo e não pode receber novas atribuições."
                    )
            if (
                responsible_seller_id is not None
                and backup_seller_id is not None
                and responsible_seller_id == backup_seller_id
            ):
                raise BusinessRuleError(
                    "O vendedor substituto deve ser diferente do vendedor responsável."
                )
        else:
            branch_id = None
            responsible_seller_id = None
            backup_seller_id = None

        public_id = generate_public_listing_id()
        while (
            self.conn.execute(
                "SELECT 1 FROM listings WHERE public_id = ?", (public_id,)
            ).fetchone()
            is not None
        ):
            public_id = generate_public_listing_id()

        listing_id = str(uuid4())
        slug = f"{_slugify(str(draft[4]))}-{listing_id[:8]}"
        qr_share_id = str(uuid4())
        qr_share_token = generate_share_token()
        qr_code_id = str(uuid4())
        stock_code = payload.stock_code.strip() if payload.stock_code else None
        expires_at = (
            (now_dt + timedelta(days=int(pkg_row[1]))).isoformat().replace("+00:00", "Z")
        )

        sponsorship_enabled = bool(payload.report_sponsorship_enabled)
        sponsorship_max = (
            payload.report_sponsorship_max_reports if sponsorship_enabled else None
        )

        def _publish_tx() -> None:
            if seller_profile_type == "private_seller" and validated_order_id is None:
                tx_active_row = self.conn.execute(
                    """
                    SELECT COUNT(*) FROM listings
                    WHERE owner_user_id = ? AND seller_profile_type = 'private_seller'
                      AND status = 'published'
                    """,
                    (user_id,),
                ).fetchone()
                if tx_active_row and int(tx_active_row[0]) >= 1:
                    raise BusinessRuleError(
                        "Limite de 1 anúncio ativo gratuito atingido para conta Particular."
                    )
            self.conn.execute(
                """
                INSERT INTO listings (
                    id, draft_id, vehicle_id, configuration_id, owner_user_id, organization_id,
                    branch_id, public_id, responsible_seller_id, backup_seller_id, stock_code,
                    seller_profile_type, slug, title, description, status, country_code,
                    region_label, city, approximate_location_only, accepts_exchange,
                    exchange_notes, report_sponsorship_enabled, report_sponsorship_max_reports,
                    published_at, expires_at, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    'published', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                )
                """,
                (
                    listing_id,
                    payload.draft_id,
                    str(veh_row[0]),
                    str(veh_row[1]) if veh_row[1] is not None else None,
                    user_id,
                    org_id,
                    branch_id,
                    public_id,
                    responsible_seller_id,
                    backup_seller_id,
                    stock_code,
                    seller_profile_type,
                    slug,
                    str(draft[4]),
                    payload.description.strip(),
                    payload.country_code,
                    payload.region_label.strip(),
                    payload.city.strip(),
                    1 if approx_location else 0,
                    1 if payload.accepts_exchange else 0,
                    payload.exchange_notes.strip() if payload.exchange_notes else None,
                    1 if sponsorship_enabled else 0,
                    sponsorship_max,
                    now,
                    expires_at,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO listing_share_links (
                    id, listing_id, public_token, source, seller_id,
                    created_by_user_id, status, created_at
                ) VALUES (?, ?, ?, 'qr_vehicle', ?, ?, 'active', ?)
                """,
                (qr_share_id, listing_id, qr_share_token, responsible_seller_id, user_id, now),
            )
            self.conn.execute(
                """
                INSERT INTO listing_qr_codes (
                    id, listing_id, share_link_id, qr_type, status, created_at, updated_at
                ) VALUES (?, ?, ?, 'vehicle_windshield', 'active', ?, ?)
                """,
                (qr_code_id, listing_id, qr_share_id, now, now),
            )
            if responsible_seller_id is not None or backup_seller_id is not None:
                self.conn.execute(
                    """
                    INSERT INTO seller_assignment_history (
                        id, listing_id, organization_id, previous_seller_id, new_seller_id,
                        previous_backup_seller_id, new_backup_seller_id,
                        changed_by_user_id, change_reason, assigned_at
                    ) VALUES (?, ?, ?, NULL, ?, NULL, ?, ?, 'initial_publish', ?)
                    """,
                    (
                        str(uuid4()),
                        listing_id,
                        org_id,
                        responsible_seller_id,
                        backup_seller_id,
                        user_id,
                        now,
                    ),
                )
            self.conn.execute(
                """
                INSERT INTO listing_prices (
                    id, listing_id, amount_minor, currency_code,
                    fx_rate_micros, fx_quoted_at, is_current, recorded_at
                ) VALUES (?, ?, ?, ?, NULL, NULL, 1, ?)
                """,
                (str(uuid4()), listing_id, payload.amount_minor, payload.currency_code, now),
            )
            self.conn.execute(
                """
                INSERT INTO listing_conditions (
                    id, listing_id, condition_summary, accepts_financing_external,
                    has_service_records, declared_annual_insurance_minor,
                    declared_insurance_currency, no_damages_declared,
                    front_tires_condition, rear_tires_condition, updated_at
                ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    listing_id,
                    payload.condition_summary.strip(),
                    1 if payload.has_service_records else 0,
                    payload.declared_annual_insurance_minor,
                    payload.currency_code
                    if payload.declared_annual_insurance_minor is not None
                    else None,
                    1 if final_no_damages else 0,
                    final_front_tires,
                    final_rear_tires,
                    now,
                ),
            )
            for idx, ver in enumerate(approved_versions):
                self.conn.execute(
                    """
                    INSERT INTO listing_media (
                        id, listing_id, media_version_id, sort_order, is_cover,
                        is_virtual_environment, plate_anonymized, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        listing_id,
                        str(ver[0]),
                        idx,
                        1 if idx == 0 else 0,
                        1 if ver[1] else 0,
                        1 if ver[2] else 0,
                        now,
                    ),
                )
            self.conn.execute(
                """
                INSERT INTO listing_publications (
                    id, listing_id, package_id, actor_user_id, idempotency_key,
                    is_sandbox, started_at, expires_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    listing_id,
                    str(pkg_row[0]),
                    user_id,
                    payload.idempotency_key,
                    1 if pkg_row[2] else 0,
                    now,
                    expires_at,
                    now,
                ),
            )
            self.conn.execute(
                "UPDATE listing_drafts SET status = 'published', updated_at = ? WHERE id = ?",
                (now, payload.draft_id),
            )
            self.conn.execute(
                """
                INSERT INTO listing_draft_status_history (
                    id, draft_id, from_status, to_status, actor_user_id, reason, created_at
                ) VALUES (?, ?, 'ready', 'published', ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    payload.draft_id,
                    user_id,
                    f"marketplace_published:{package_code_to_use}",
                    now,
                ),
            )
            if validated_order_id is not None:
                self.conn.execute(
                    """
                    UPDATE publication_orders
                    SET status = 'consumed', listing_id = ?, published_at = ?,
                        expires_at = ?, updated_at = ?
                    WHERE id = ? AND status = 'paid_sandbox'
                    """,
                    (listing_id, now, expires_at, now, validated_order_id),
                )
            # Consentimento obrigatório versionado (Decisão A7)
            consent_record_id = str(uuid4())
            history_event_id = str(uuid4())
            self.conn.execute(
                """
                INSERT INTO consent_records (
                    id, user_id, organization_id, vehicle_id, listing_id,
                    purpose, scope, terms_version, accepted_at, revoked_at, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
                """,
                (
                    consent_record_id,
                    user_id,
                    org_id,
                    str(veh_row[0]),
                    listing_id,
                    "listing_publication_and_historical_media",
                    "anonymized_history_autoreport",
                    payload.terms_version,
                    now,
                    json.dumps(
                        {
                            "sellerProfileType": seller_profile_type,
                            "reportSponsorshipEnabled": sponsorship_enabled,
                            "reportSponsorshipMaxReports": sponsorship_max,
                        }
                    ),
                ),
            )
            # Evento inicial sanitizado no AutoPassport (sem fabricar ownership_links!)
            self.conn.execute(
                """
                INSERT INTO vehicle_history_events (
                    id, vehicle_id, actor_user_id, event_type, evidence_level,
                    title, summary, occurred_at, source_type, source_id,
                    organization_id, country_code, status, supersedes_event_id,
                    metadata_json, created_at
                ) VALUES (
                    ?, ?, ?, 'listing_published', 'declared', ?, ?, ?,
                    'listing', ?, ?, ?, 'active', NULL, ?, ?
                )
                """,
                (
                    history_event_id,
                    str(veh_row[0]),
                    user_id,
                    "Anúncio publicado",
                    (
                        f"Registro comercial declarado ({seller_profile_type}) em "
                        f"{payload.city.strip()}/{payload.country_code}."
                    ),
                    now,
                    listing_id,
                    org_id,
                    payload.country_code,
                    json.dumps(
                        {
                            "listingId": listing_id,
                            "countryCode": payload.country_code,
                            "city": payload.city.strip(),
                            "sellerProfileType": seller_profile_type,
                            "amountMinor": payload.amount_minor,
                            "currencyCode": payload.currency_code,
                        }
                    ),
                    now,
                ),
            )
            # Leitura de hodômetro declarada no anúncio (revisão não-acusatória em queda).
            # Prioriza declaredOdometerKm preservado no draft em casos D12 (múltiplos vendedores).
            odo_km_val: int | None = None
            odo_raw_val: int | None = None
            odo_unit_val = "km"
            wp_row = self.conn.execute(
                "SELECT wizard_payload_json FROM listing_drafts WHERE id = ?",
                (payload.draft_id,),
            ).fetchone()
            if wp_row and wp_row[0]:
                try:
                    wp_data = json.loads(str(wp_row[0]))
                    if isinstance(wp_data, dict):
                        if wp_data.get("declaredOdometerKm") is not None:
                            odo_km_val = int(wp_data["declaredOdometerKm"])
                        if wp_data.get("odometerUnit") in ("km", "mi"):
                            odo_unit_val = str(wp_data["odometerUnit"])
                        raw_str = wp_data.get("odometerRaw")
                        if raw_str is not None and str(raw_str).strip().isdigit():
                            odo_raw_val = int(str(raw_str).strip())
                except (ValueError, TypeError):
                    odo_km_val = None
            if odo_km_val is None and veh_row[4] is not None:
                odo_km_val = int(veh_row[4])
            if odo_raw_val is None:
                odo_raw_val = odo_km_val
            if odo_km_val is not None:
                prev_odo_row = self.conn.execute(
                    "SELECT MAX(reading_km) FROM odometer_records WHERE vehicle_id = ?",
                    (str(veh_row[0]),),
                ).fetchone()
                prev_max_km = (
                    int(prev_odo_row[0])
                    if prev_odo_row and prev_odo_row[0] is not None
                    else None
                )
                rollback_flag = 1 if (prev_max_km is not None and odo_km_val < prev_max_km) else 0
                review_note = (
                    "Leitura inferior a registro anterior — encaminhada para revisão técnica "
                    "não-acusatória."
                    if rollback_flag
                    else None
                )
                self.conn.execute(
                    """
                    INSERT INTO odometer_records (
                        id, vehicle_id, recorded_by_user_id, reading_km, recorded_at,
                        evidence_level, source_label, source_id, raw_value, original_unit,
                        rollback_review_flagged, review_note, created_at
                    ) VALUES (?, ?, ?, ?, ?, 'declared', 'listing_publish', ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        str(veh_row[0]),
                        user_id,
                        odo_km_val,
                        now,
                        listing_id,
                        odo_raw_val,
                        odo_unit_val,
                        rollback_flag,
                        review_note,
                        now,
                    ),
                )
            # Vincula comprovantes/manuais anexados ao rascunho ao anúncio publicado
            self.conn.execute(
                """
                UPDATE vehicle_documents
                SET listing_id = ?, updated_at = ?
                WHERE draft_id = ? AND status = 'active'
                """,
                (listing_id, now, payload.draft_id),
            )
            # Captura histórica passiva (Fase 3): snapshot v1, passagem, fotos e avarias
            AutoPassportCaptureService(self.conn).capture_listing_published(
                listing_id=listing_id,
                vehicle_id=str(veh_row[0]),
                owner_user_id=user_id,
                organization_id=org_id,
                seller_profile_type=seller_profile_type,
                amount_minor=payload.amount_minor,
                currency_code=payload.currency_code,
                country_code=payload.country_code,
                city=payload.city.strip(),
                region_label=payload.region_label.strip(),
                odometer_km=odo_km_val,
                odometer_unit=odo_unit_val,
                front_tires_condition=final_front_tires,
                rear_tires_condition=final_rear_tires,
                no_damages_declared=final_no_damages,
                consent_record_id=consent_record_id,
                history_event_id=history_event_id,
                effective_at=now,
                trigger_event="published",
                commit=False,
            )
            self.conn.commit()

        run_with_lock_retry(_publish_tx)
        return self.get_listing_detail(listing_id)

    def _query_listing_rows(self, listing_id: str | None = None) -> list[tuple[Any, ...]]:
        where_clause = "WHERE l.id = ?" if listing_id else "WHERE l.status = 'published'"
        params = (listing_id,) if listing_id else ()
        return self.conn.execute(
            f"""
            SELECT l.id, l.draft_id, l.vehicle_id, l.configuration_id, l.slug, l.title, l.status,
                   l.seller_profile_type, l.country_code, l.region_label, l.city,
                   l.approximate_location_only, l.accepts_exchange, l.published_at,
                   p.amount_minor, p.currency_code,
                   v.model_year, v.origin_market_code, v.current_odometer_km,
                   v.steering_position, v.steering_conversion_status,
                   l.description, l.exchange_notes,
                   mk.name, md.name, tr.name, vc.body_style,
                   e.fuel_type, t.transmission_type, t.drivetrain,
                   e.power_hp, vc.urban_consumption_kml_x10,
                   (SELECT vi.masked_value FROM vehicle_identifiers vi
                    WHERE vi.vehicle_id = v.id LIMIT 1),
                   (SELECT lm.media_version_id FROM listing_media lm
                    WHERE lm.listing_id = l.id
                    ORDER BY lm.is_cover DESC, lm.sort_order ASC LIMIT 1),
                   (SELECT lm.is_virtual_environment FROM listing_media lm
                    WHERE lm.listing_id = l.id
                    ORDER BY lm.is_cover DESC, lm.sort_order ASC LIMIT 1),
                   l.public_id,
                   l.organization_id,
                   o.name,
                   o.logo_url,
                   l.branch_id,
                   b.name,
                   l.stock_code,
                   l.sheet_generated_at,
                   l.sheet_generated_count,
                   rs.id, rs.display_name, rs.job_title, rs.profile_photo_url,
                   rs.availability_status, rs.status,
                   bs.id, bs.display_name, bs.job_title, bs.profile_photo_url,
                   bs.availability_status, bs.status,
                   (SELECT lsl.public_token FROM listing_share_links lsl
                    WHERE lsl.listing_id = l.id
                      AND lsl.source = 'qr_vehicle'
                      AND lsl.status = 'active'
                    ORDER BY lsl.created_at ASC LIMIT 1),
                   l.report_sponsorship_enabled,
                   l.report_sponsorship_max_reports
            FROM listings l
            JOIN listing_prices p ON p.listing_id = l.id AND p.is_current = 1
            JOIN vehicles v ON v.id = l.vehicle_id
            LEFT JOIN organizations o ON o.id = l.organization_id
            LEFT JOIN branches b ON b.id = l.branch_id
            LEFT JOIN store_sellers rs ON rs.id = l.responsible_seller_id
            LEFT JOIN store_sellers bs ON bs.id = l.backup_seller_id
            LEFT JOIN vehicle_configurations vc ON vc.id = l.configuration_id
            LEFT JOIN trims tr ON tr.id = vc.trim_id
            LEFT JOIN model_years my ON my.id = tr.model_year_id
            LEFT JOIN generations g ON g.id = my.generation_id
            LEFT JOIN vehicle_models md ON md.id = g.model_id
            LEFT JOIN makes mk ON mk.id = md.make_id
            LEFT JOIN engines e ON e.id = vc.engine_id
            LEFT JOIN transmissions t ON t.id = vc.transmission_id
            {where_clause}
            ORDER BY l.published_at DESC
            """,
            params,
        ).fetchall()

    def _row_to_summary(
        self, row: tuple[Any, ...], criteria: MatchCriteria | None = None
    ) -> ListingSummaryRead:
        cfg_id = str(row[3]) if row[3] is not None else None
        country_code = str(row[8])
        currency_code = str(row[15])
        amount_minor = int(row[14])
        body_style = str(row[26]) if row[26] is not None else None
        fuel_type = str(row[27]) if row[27] is not None else None
        transmission_type = str(row[28]) if row[28] is not None else None
        drivetrain = str(row[29]) if row[29] is not None else None
        accepts_exchange = bool(row[12])
        odometer_km = int(row[18]) if row[18] is not None else None
        cover_ver_id = str(row[33]) if row[33] is not None else None

        match_score = (
            calculate_vehicle_match_score(
                country_code=country_code,
                currency_code=currency_code,
                amount_minor=amount_minor,
                body_style=body_style,
                fuel_type=fuel_type,
                transmission_type=transmission_type,
                drivetrain=drivetrain,
                accepts_exchange=accepts_exchange,
                has_configuration=cfg_id is not None,
                odometer_km=odometer_km,
                criteria=criteria,
            )
            if criteria is not None
            else None
        )

        public_id = str(row[35]) if row[35] is not None else None
        identifier_for_path = public_id or str(row[0])
        qr_token = str(row[56]) if row[56] is not None else None
        public_path = f"/v/{identifier_for_path}"
        qr_target_path = (
            f"{public_path}?src=qr_vehicle&st={qr_token}"
            if qr_token
            else f"{public_path}?src=qr_vehicle"
        )
        responsible_seller = (
            ListingSellerBadgeRead(
                id=str(row[44]),
                displayName=str(row[45]),
                jobTitle=str(row[46]),
                profilePhotoUrl=str(row[47]) if row[47] is not None else None,
                availabilityStatus=str(row[48]),
                status=str(row[49]),
            )
            if row[44] is not None
            else None
        )
        backup_seller = (
            ListingSellerBadgeRead(
                id=str(row[50]),
                displayName=str(row[51]),
                jobTitle=str(row[52]),
                profilePhotoUrl=str(row[53]) if row[53] is not None else None,
                availabilityStatus=str(row[54]),
                status=str(row[55]),
            )
            if row[50] is not None
            else None
        )

        return ListingSummaryRead(
            id=str(row[0]),
            draftId=str(row[1]),
            vehicleId=str(row[2]),
            configurationId=cfg_id,
            slug=str(row[4]),
            title=str(row[5]),
            status=str(row[6]),
            sellerProfileType=str(row[7]),
            countryCode=country_code,
            regionLabel=str(row[9]),
            city=str(row[10]),
            approximateLocationOnly=bool(row[11]),
            acceptsExchange=accepts_exchange,
            amountMinor=amount_minor,
            currencyCode=currency_code,  # type: ignore[arg-type]
            makeName=str(row[23]) if row[23] is not None else None,
            modelName=str(row[24]) if row[24] is not None else None,
            trimName=str(row[25]) if row[25] is not None else None,
            modelYear=int(row[16]),
            originMarketCode=str(row[17]),
            bodyStyle=body_style,
            fuelType=fuel_type,
            transmissionType=transmission_type,
            drivetrain=drivetrain,
            powerHp=int(row[30]) if row[30] is not None else None,
            urbanConsumptionKmlX10=int(row[31]) if row[31] is not None else None,
            odometerKm=odometer_km,
            maskedIdentifier=str(row[32] or "****"),
            coverImageUrl=f"/api/v1/marketplace/media/{cover_ver_id}" if cover_ver_id else None,
            coverIsVirtualEnvironment=bool(row[34]),
            matchScore=match_score,
            publishedAt=str(row[13]),
            publicId=public_id,
            publicPath=public_path,
            qrTargetPath=qr_target_path,
            organizationId=str(row[36]) if row[36] is not None else None,
            organizationName=str(row[37]) if row[37] is not None else None,
            organizationLogoUrl=str(row[38]) if row[38] is not None else None,
            branchId=str(row[39]) if row[39] is not None else None,
            branchName=str(row[40]) if row[40] is not None else None,
            stockCode=str(row[41]) if row[41] is not None else None,
            sheetGeneratedAt=str(row[42]) if row[42] is not None else None,
            sheetGeneratedCount=int(row[43]) if row[43] is not None else 0,
            responsibleSeller=responsible_seller,
            backupSeller=backup_seller,
            reportSponsorshipEnabled=(
                bool(row[57]) if len(row) > 57 and row[57] is not None else False
            ),
            reportSponsorshipMaxReports=(
                int(row[58]) if len(row) > 58 and row[58] is not None else None
            ),
        )

    def search_listings(
        self,
        *,
        q: str | None = None,
        country_code: str | None = None,
        currency_code: str | None = None,
        max_amount_minor: int | None = None,
        body_style: str | None = None,
        fuel_type: str | None = None,
        transmission_type: str | None = None,
        drivetrain: str | None = None,
        accepts_exchange: bool | None = None,
        lat: float | None = None,
        lng: float | None = None,
        radius_km: float | None = None,
        include_match_score: bool = True,
        actor_user_id: str | None = None,
        record_event: bool = False,
    ) -> list[ListingSummaryRead]:
        criteria = (
            MatchCriteria(
                country_code=country_code,
                currency_code=currency_code,
                max_amount_minor=max_amount_minor,
                body_style=body_style,
                fuel_type=fuel_type,
                transmission_type=transmission_type,
                drivetrain=drivetrain,
                accepts_exchange=accepts_exchange,
            )
            if include_match_score
            else None
        )
        rows = self._query_listing_rows()
        results: list[ListingSummaryRead] = []
        q_norm = q.strip().lower() if q and q.strip() else None
        geo_coords_by_listing: dict[str, tuple[float, float]] | None = None
        if lat is not None and lng is not None and radius_km is not None:
            loc_rows = self.conn.execute(
                """
                SELECT l.id, bl.latitude, bl.longitude
                FROM listings l
                JOIN branches b ON (
                    b.id = l.branch_id
                    OR (
                        l.branch_id IS NULL
                        AND b.organization_id = l.organization_id
                        AND b.is_headquarters = 1
                    )
                )
                JOIN branch_locations bl ON bl.branch_id = b.id
                WHERE l.status = 'published'
                """
            ).fetchall()
            geo_coords_by_listing = {
                str(r[0]): (float(r[1]), float(r[2])) for r in loc_rows
            }

        for raw in rows:
            summary = self._row_to_summary(tuple(raw), criteria)
            if (
                geo_coords_by_listing is not None
                and lat is not None
                and lng is not None
                and radius_km is not None
            ):
                coords = geo_coords_by_listing.get(summary.id)
                if coords is None or haversine_km(lat, lng, coords[0], coords[1]) > radius_km:
                    continue
            if country_code and summary.country_code != country_code:
                continue
            if currency_code and summary.currency_code != currency_code:
                continue
            if max_amount_minor is not None and summary.amount_minor > max_amount_minor:
                continue
            if body_style and summary.body_style != body_style:
                continue
            if fuel_type and (not summary.fuel_type or fuel_type not in summary.fuel_type):
                continue
            if transmission_type:
                is_auto = summary.transmission_type in ("automatic", "cvt", "ecvt", "dht", "dct")
                if transmission_type == "automatic" and not is_auto:
                    continue
                if (
                    transmission_type != "automatic"
                    and summary.transmission_type != transmission_type
                ):
                    continue
            if drivetrain and summary.drivetrain != drivetrain:
                continue
            if accepts_exchange is True and not summary.accepts_exchange:
                continue
            if q_norm:
                haystack = " ".join(
                    filter(
                        None,
                        [
                            summary.title,
                            summary.make_name,
                            summary.model_name,
                            summary.trim_name,
                            summary.city,
                            summary.region_label,
                            summary.fuel_type,
                            summary.body_style,
                        ],
                    )
                ).lower()
                if q_norm not in haystack:
                    continue
            results.append(summary)

        if include_match_score:
            results.sort(
                key=lambda item: (item.match_score.score if item.match_score else 0),
                reverse=True,
            )
        if record_event:
            VerificationsRepository(self.conn).record_search_event(
                actor_user_id=actor_user_id,
                query_text=q,
                filters={
                    "countryCode": country_code,
                    "currencyCode": currency_code,
                    "maxAmountMinor": max_amount_minor,
                    "bodyStyle": body_style,
                    "fuelType": fuel_type,
                    "transmissionType": transmission_type,
                    "drivetrain": drivetrain,
                    "acceptsExchange": accepts_exchange,
                },
                results_count=len(results),
                search_mode="structured",
                country_code=country_code,
            )
        return results

    def list_my_listings(self, user_id: str) -> MyListingsResponse:
        rows = self.conn.execute(
            """
            SELECT l.id
            FROM listings l
            WHERE l.owner_user_id = ?
            ORDER BY l.published_at DESC
            """,
            (user_id,),
        ).fetchall()
        items: list[ListingSummaryRead] = []
        active_private = 0
        for row in rows:
            matched = self._query_listing_rows(listing_id=str(row[0]))
            if matched:
                summary = self._row_to_summary(tuple(matched[0]), criteria=None)
                items.append(summary)
                if (
                    summary.status == "published"
                    and summary.seller_profile_type == "private_seller"
                ):
                    active_private += 1
        return MyListingsResponse(
            items=items,
            activePrivateCount=active_private,
            freePrivateQuotaRemaining=max(0, 1 - active_private),
        )

    def update_listing_status(
        self, user_id: str, listing_id: str, payload: ListingStatusUpdateRequest
    ) -> ListingSummaryRead:
        row = self.conn.execute(
            "SELECT id, owner_user_id, organization_id, status FROM listings WHERE id = ?",
            (listing_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        owner_id = str(row[1])
        org_id = str(row[2]) if row[2] is not None else None
        if owner_id != user_id:
            has_membership = False
            if org_id:
                mem = self.conn.execute(
                    "SELECT 1 FROM memberships WHERE organization_id = ? AND user_id = ? "
                    "AND status = 'active'",
                    (org_id, user_id),
                ).fetchone()
                has_membership = mem is not None
            if not has_membership:
                raise PermissionDeniedError("Somente o anunciante pode encerrar este anúncio.")
        if str(row[3]) != "published":
            raise BusinessRuleError("Somente anúncios publicados podem ser encerrados.")

        now = _utc_now()

        def _upd() -> None:
            self.conn.execute(
                "UPDATE listings SET status = ?, updated_at = ? WHERE id = ?",
                (payload.status, now, listing_id),
            )
            self.conn.execute(
                """
                INSERT INTO audit_logs (
                    id, actor_user_id, organization_id, action,
                    resource_type, resource_id, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, 'listing', ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    user_id,
                    org_id,
                    f"listing_marked_{payload.status}",
                    listing_id,
                    json.dumps(
                        {
                            "status": payload.status,
                            "salePriceMinor": payload.sale_price_minor,
                            "reason": payload.reason,
                        },
                        ensure_ascii=False,
                    ),
                    now,
                ),
            )
            AutoPassportCaptureService(self.conn).capture_listing_status_changed(
                listing_id=listing_id,
                new_status=payload.status,
                actor_user_id=user_id,
                commit=False,
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        VerificationsRepository(self.conn).record_listing_event(
            ListingEventCreateRequest(
                listingId=listing_id,
                eventType="listing_closed",
                metadata={"status": payload.status},
            ),
            actor_user_id=user_id,
        )
        matched = self._query_listing_rows(listing_id=listing_id)
        return self._row_to_summary(tuple(matched[0]), criteria=None)

    def simulate_financing(
        self, user_id: str, payload: FinancingSimulationRequest
    ) -> FinancingSimulationResponse:
        if payload.down_payment_minor >= payload.vehicle_price_minor:
            raise BusinessRuleError("A entrada deve ser menor que o valor do veículo.")
        principal = payload.vehicle_price_minor - payload.down_payment_minor
        rate = payload.monthly_interest_rate_pct / 100.0
        n = payload.months
        if rate == 0.0:
            monthly_float = principal / n
        else:
            factor = (1.0 + rate) ** n
            monthly_float = principal * (rate * factor) / (factor - 1.0)
        monthly_minor = int(round(monthly_float))
        total_paid_minor = monthly_minor * n
        total_interest_minor = max(0, total_paid_minor - principal)

        if payload.listing_id:
            exists = self.conn.execute(
                "SELECT 1 FROM listings WHERE id = ?", (payload.listing_id,)
            ).fetchone()
            if exists:
                VerificationsRepository(self.conn).record_listing_event(
                    ListingEventCreateRequest(
                        listingId=payload.listing_id,
                        eventType="financing_simulated",
                        metadata={"months": n, "ratePct": str(payload.monthly_interest_rate_pct)},
                    ),
                    actor_user_id=user_id,
                )

        return FinancingSimulationResponse(
            currencyCode=payload.currency_code,
            vehiclePriceMinor=payload.vehicle_price_minor,
            downPaymentMinor=payload.down_payment_minor,
            financedAmountMinor=principal,
            months=n,
            monthlyInterestRatePct=payload.monthly_interest_rate_pct,
            monthlyPaymentMinor=monthly_minor,
            totalPaidMinor=total_paid_minor,
            totalInterestMinor=total_interest_minor,
            isPureMathSimulation=True,
            disclaimer=(
                "Simulação puramente matemática (Tabela Price); não constitui solicitação "
                "de crédito, aprovação bancária nem intermediação financeira."
            ),
        )

    def get_listing_detail(self, listing_id: str) -> ListingDetailRead:
        rows = self._query_listing_rows(listing_id=listing_id)
        if not rows:
            raise ResourceNotFoundError("Published listing not found.")
        row = tuple(rows[0])
        summary = self._row_to_summary(row, criteria=None)

        cond_row = self.conn.execute(
            """
            SELECT condition_summary, has_service_records, declared_annual_insurance_minor,
                   no_damages_declared, front_tires_condition, rear_tires_condition
            FROM listing_conditions WHERE listing_id = ?
            """,
            (listing_id,),
        ).fetchone()
        media_rows = self.conn.execute(
            """
            SELECT lm.id, lm.media_version_id, lm.sort_order, lm.is_cover,
                   lm.is_virtual_environment, lm.plate_anonymized,
                   ma.capture_step_code, ma.damage_type, ma.damage_notes,
                   ma.damage_markers_json, ma.damage_repaired, ma.damage_photo_stage,
                   ma.damage_group_id
            FROM listing_media lm
            JOIN media_versions mv ON mv.id = lm.media_version_id
            JOIN media_assets ma ON ma.id = mv.media_asset_id
            WHERE lm.listing_id = ?
              AND mv.version_kind != 'original_private'
              AND mv.storage_scope = 'public_approved'
            ORDER BY lm.is_cover DESC, lm.sort_order ASC
            """,
            (listing_id,),
        ).fetchall()

        specs: list[SpecificationProvenanceRead] = []
        if summary.configuration_id:
            try:
                cfg = VehicleMasterRepository(self.conn).get_configuration_detail(
                    summary.configuration_id
                )
                specs = cfg.specifications
            except ResourceNotFoundError:
                specs = []

        declared_insurance = (
            int(cond_row[2]) if cond_row and cond_row[2] is not None else None
        )
        owner_meta = self.conn.execute(
            "SELECT owner_user_id, organization_id, branch_id FROM listings WHERE id = ?",
            (listing_id,),
        ).fetchone()
        threshold_row = self.conn.execute(
            "SELECT offers_enabled FROM private_offer_thresholds WHERE listing_id = ?",
            (listing_id,),
        ).fetchone()
        owner_user_id = str(owner_meta[0]) if owner_meta and owner_meta[0] is not None else None
        org_public_id = (
            str(owner_meta[1]) if owner_meta and owner_meta[1] is not None else None
        )
        branch_public_id = (
            str(owner_meta[2]) if owner_meta and owner_meta[2] is not None else None
        )
        pro_public_user_id = (
            owner_user_id
            if owner_user_id and summary.seller_profile_type == "independent_pro"
            else None
        )
        offers_enabled = bool(threshold_row[0]) if threshold_row is not None else True

        identity_verified = False
        if owner_user_id:
            id_badge_row = self.conn.execute(
                """
                SELECT 1 FROM verification_badges
                WHERE subject_type = 'user'
                  AND subject_id = ?
                  AND badge_code = 'identity_verified'
                  AND status = 'active'
                LIMIT 1
                """,
                (owner_user_id,),
            ).fetchone()
            identity_verified = id_badge_row is not None

        seller_display_name: str | None = None
        seller_logo_url: str | None = None
        physical_store_verified = False
        org_slug: str | None = None
        pro_slug: str | None = None

        if summary.seller_profile_type == "dealer" and org_public_id:
            org_row = self.conn.execute(
                """
                SELECT name, slug, logo_url, verification_status
                FROM organizations
                WHERE id = ?
                """,
                (org_public_id,),
            ).fetchone()
            if org_row is not None:
                seller_display_name = str(org_row[0]) if org_row[0] is not None else None
                org_slug = str(org_row[1]) if org_row[1] is not None else None
                seller_logo_url = str(org_row[2]) if org_row[2] is not None else None
                if str(org_row[3] or "") == "verified":
                    physical_store_verified = True
            if not physical_store_verified:
                if branch_public_id:
                    branch_badge = self.conn.execute(
                        """
                        SELECT 1 FROM verification_badges
                        WHERE subject_type = 'branch'
                          AND subject_id = ?
                          AND badge_code = 'physical_store_verified'
                          AND status = 'active'
                        LIMIT 1
                        """,
                        (branch_public_id,),
                    ).fetchone()
                    physical_store_verified = branch_badge is not None
                else:
                    any_branch_badge = self.conn.execute(
                        """
                        SELECT 1 FROM branches b
                        JOIN verification_badges vb
                          ON vb.subject_type = 'branch'
                         AND vb.subject_id = b.id
                         AND vb.badge_code = 'physical_store_verified'
                         AND vb.status = 'active'
                        WHERE b.organization_id = ?
                          AND b.status = 'active'
                        LIMIT 1
                        """,
                        (org_public_id,),
                    ).fetchone()
                    physical_store_verified = any_branch_badge is not None
        elif summary.seller_profile_type == "independent_pro" and owner_user_id:
            pro_row = self.conn.execute(
                """
                SELECT display_name, slug, logo_url
                FROM profiles
                WHERE user_id = ? AND profile_type = 'independent_pro'
                LIMIT 1
                """,
                (owner_user_id,),
            ).fetchone()
            if pro_row is not None:
                seller_display_name = str(pro_row[0]) if pro_row[0] is not None else None
                pro_slug = str(pro_row[1]) if pro_row[1] is not None else None
                seller_logo_url = str(pro_row[2]) if pro_row[2] is not None else None
            # Regra de negócio: loja virtual nunca recebe selo de loja física.
            physical_store_verified = False
        elif summary.seller_profile_type == "private_seller" and owner_user_id:
            priv_row = self.conn.execute(
                """
                SELECT display_name
                FROM profiles
                WHERE user_id = ? AND profile_type = 'private_seller'
                LIMIT 1
                """,
                (owner_user_id,),
            ).fetchone()
            if priv_row is not None and priv_row[0]:
                seller_display_name = str(priv_row[0])
            else:
                user_row = self.conn.execute(
                    "SELECT name FROM user WHERE id = ? LIMIT 1",
                    (owner_user_id,),
                ).fetchone()
                if user_row is not None and user_row[0]:
                    seller_display_name = str(user_row[0])
            seller_logo_url = None
            physical_store_verified = False

        initial_tco = calculate_tco(
            TcoCalculationRequest(
                amountMinor=summary.amount_minor,
                currencyCode=summary.currency_code,
                consumptionKmlX10=summary.urban_consumption_kml_x10,
                annualInsuranceMinor=declared_insurance,
            )
        )
        location_notice = (
            "Vendedor particular: exibindo cidade/região aproximada (endereço privado protegido)."
            if summary.approximate_location_only
            else "Perfil comercial: região/cidade informada para atendimento."
        )

        def _parse_damage_markers(raw_val: Any) -> list[DamageMarkerPoint]:
            if not raw_val:
                return []
            try:
                parsed = json.loads(str(raw_val))
                if isinstance(parsed, list):
                    return [
                        DamageMarkerPoint.model_validate(item)
                        for item in parsed[:10]
                        if isinstance(item, dict)
                    ]
            except (ValueError, TypeError):
                return []
            return []

        doc_count_row = self.conn.execute(
            """
            SELECT COUNT(*) FROM vehicle_documents
            WHERE listing_id = ? AND status = 'active'
            """,
            (listing_id,),
        ).fetchone()
        maintenance_docs_count = int(doc_count_row[0] or 0) if doc_count_row else 0

        return ListingDetailRead(
            summary=summary,
            description=str(row[21]),
            exchangeNotes=str(row[22]) if row[22] is not None else None,
            conditionSummary=str(cond_row[0]) if cond_row else "Condição declarada pelo vendedor.",
            hasServiceRecords=bool(cond_row[1]) if cond_row else False,
            maintenanceDocumentsCount=maintenance_docs_count,
            declaredAnnualInsuranceMinor=declared_insurance,
            noDamagesDeclared=(
                bool(cond_row[3])
                if cond_row and len(cond_row) > 3 and cond_row[3] is not None
                else False
            ),
            frontTiresCondition=(
                str(cond_row[4])
                if cond_row and len(cond_row) > 4 and cond_row[4] is not None
                else None
            ),
            rearTiresCondition=(
                str(cond_row[5])
                if cond_row and len(cond_row) > 5 and cond_row[5] is not None
                else None
            ),
            organizationId=org_public_id,
            organizationSlug=org_slug,
            proSellerUserId=pro_public_user_id,
            proSellerSlug=pro_slug,
            sellerDisplayName=seller_display_name,
            sellerLogoUrl=seller_logo_url,
            physicalStoreVerified=physical_store_verified,
            identityVerified=identity_verified,
            offersEnabled=offers_enabled,
            locationNotice=location_notice,
            steeringPosition=str(row[19]),
            steeringConversionStatus=str(row[20]),
            media=[
                PublicListingMediaRead(
                    id=str(m[0]),
                    mediaVersionId=str(m[1]),
                    sortOrder=int(m[2]),
                    isCover=bool(m[3]),
                    isVirtualEnvironment=bool(m[4]),
                    plateAnonymized=bool(m[5]),
                    captureStepCode=str(m[6]) if len(m) > 6 and m[6] is not None else None,
                    damageType=str(m[7]) if len(m) > 7 and m[7] is not None else None,
                    damageNotes=str(m[8]) if len(m) > 8 and m[8] is not None else None,
                    damageMarkers=_parse_damage_markers(m[9] if len(m) > 9 else None),
                    damageRepaired=bool(m[10]) if len(m) > 10 and m[10] is not None else False,
                    damagePhotoStage=str(m[11]) if len(m) > 11 and m[11] is not None else None,
                    damageGroupId=str(m[12]) if len(m) > 12 and m[12] is not None else None,
                    url=f"/api/v1/marketplace/media/{m[1]}",
                )
                for m in media_rows
            ],
            specifications=specs,
            initialTco=initial_tco,
        )

    def read_public_listing_media(self, version_id: str) -> tuple[bytes, str]:
        row = self.conn.execute(
            """
            SELECT mv.storage_key, mv.mime_type, mv.version_kind, mv.storage_scope, l.status
            FROM media_versions mv
            LEFT JOIN listing_media lm ON lm.media_version_id = mv.id
            LEFT JOIN listings l ON l.id = lm.listing_id
            WHERE mv.id = ?
            """,
            (version_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Media version not found.")
        if (
            str(row[2]) == "original_private"
            or str(row[3]) != "public_approved"
            or str(row[4] or "") != "published"
        ):
            raise PermissionDeniedError("Private or unpublished media cannot be accessed publicly.")
        data = self.storage.get_bytes(str(row[0]))
        if data is None:
            raise ResourceNotFoundError("Stored public media binary not found.")
        return data, str(row[1])

    def interpret_intent(
        self,
        payload: SearchIntentRequest,
        *,
        user_id: str | None,
        ai_paid_calls_enabled: bool,
    ) -> SearchIntentResponse:
        parsed = parse_buyer_intent(
            payload.query,
            input_mode=payload.input_mode,
            ai_paid_calls_enabled=ai_paid_calls_enabled,
        )
        now = _utc_now()
        intent_json = json.dumps(
            {
                "countryCode": parsed.country_code,
                "currencyCode": parsed.currency_code,
                "maxAmountMinor": parsed.max_amount_minor,
                "bodyStyle": parsed.body_style,
                "fuelType": parsed.fuel_type,
                "transmissionType": parsed.transmission_type,
                "drivetrain": parsed.drivetrain,
                "acceptsExchange": parsed.accepts_exchange,
                "keywords": parsed.keywords,
            },
            ensure_ascii=False,
        )

        def _log_intent() -> None:
            self.conn.execute(
                """
                INSERT INTO buyer_intents (
                    id, user_id, input_mode, raw_query,
                    extracted_intent_json, ai_provider_used, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    user_id,
                    payload.input_mode,
                    payload.query.strip(),
                    intent_json,
                    parsed.provider,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO ai_usage_events (
                    id, task_name, user_id, organization_id, provider, model,
                    prompt_version, latency_ms, estimated_cost_micros,
                    paid_call_blocked, status, created_at
                ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 0, ?, 'succeeded', ?)
                """,
                (
                    str(uuid4()),
                    f"marketplace_{payload.input_mode}_intent",
                    user_id,
                    parsed.provider,
                    parsed.model,
                    parsed.prompt_version,
                    parsed.latency_ms,
                    1 if parsed.paid_call_blocked else 0,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_log_intent)

        listings = self.search_listings(
            q=None,
            country_code=parsed.country_code,
            currency_code=parsed.currency_code,
            max_amount_minor=parsed.max_amount_minor,
            body_style=parsed.body_style,
            fuel_type=parsed.fuel_type,
            transmission_type=parsed.transmission_type,
            drivetrain=parsed.drivetrain,
            accepts_exchange=parsed.accepts_exchange,
            include_match_score=True,
        )
        if parsed.keywords:
            filtered = [
                item
                for item in listings
                if any(
                    kw
                    in " ".join(
                        filter(
                            None,
                            [item.title, item.make_name, item.model_name, item.trim_name],
                        )
                    ).lower()
                    for kw in parsed.keywords
                )
            ]
            if filtered:
                listings = filtered

        VerificationsRepository(self.conn).record_search_event(
            actor_user_id=user_id,
            query_text=payload.query,
            filters=json.loads(intent_json),
            results_count=len(listings),
            search_mode=f"ai_{payload.input_mode}",
            country_code=parsed.country_code,
        )

        return SearchIntentResponse(
            intent=SearchIntentExtractedRead(
                countryCode=parsed.country_code,
                currencyCode=parsed.currency_code,
                maxAmountMinor=parsed.max_amount_minor,
                bodyStyle=parsed.body_style,
                fuelType=parsed.fuel_type,
                transmissionType=parsed.transmission_type,
                drivetrain=parsed.drivetrain,
                acceptsExchange=parsed.accepts_exchange,
                useCaseTags=parsed.use_case_tags,
                keywords=parsed.keywords,
                explanation=parsed.explanation,
                clarifyingQuestions=parsed.clarifying_questions,
                provider=parsed.provider,
                paidCallBlocked=parsed.paid_call_blocked,
            ),
            listings=listings,
        )

    def compare_items(self, payload: CompareRequest) -> CompareResponse:
        compared: list[ComparedItemRead] = []
        vm_repo = VehicleMasterRepository(self.conn)

        for target in payload.items:
            if target.item_type == "listing":
                detail = self.get_listing_detail(target.item_id)
                s = detail.summary
                torque = next(
                    (
                        int(float(sp.value_normalized))
                        for sp in detail.specifications
                        if sp.field_key == "torque" and sp.value_normalized
                    ),
                    None,
                )
                highway = next(
                    (
                        int(round(float(sp.value_normalized) * 10))
                        for sp in detail.specifications
                        if sp.field_key == "highway_consumption" and sp.value_normalized
                    ),
                    None,
                )
                compared.append(
                    ComparedItemRead(
                        itemType="listing",
                        itemId=s.id,
                        originBadge="Anúncio Publicado (Unidade Real)",
                        title=s.title,
                        marketOrCountry=f"{s.country_code} · {s.city}",
                        amountMinor=s.amount_minor,
                        currencyCode=s.currency_code,
                        modelYear=s.model_year,
                        bodyStyle=s.body_style,
                        fuelType=s.fuel_type,
                        transmissionType=s.transmission_type,
                        drivetrain=s.drivetrain,
                        powerHp=s.power_hp,
                        torqueNm=torque,
                        urbanConsumptionKmlX10=s.urban_consumption_kml_x10,
                        highwayConsumptionKmlX10=highway,
                        odometerKm=s.odometer_km,
                        tcoMonthlyMinor=detail.initial_tco.monthly_average_minor,
                        tcoNote="TCO mensal sem duplicar compra + depreciação.",
                    )
                )
            else:
                cfg = vm_repo.get_configuration_detail(target.item_id)
                compared.append(
                    ComparedItemRead(
                        itemType="catalog_configuration",
                        itemId=cfg.id,
                        originBadge="Catálogo Técnico (Referência)",
                        title=f"{cfg.make_name} {cfg.model_name} · {cfg.trim_name}",
                        marketOrCountry=f"Mercado {cfg.market_code}",
                        amountMinor=None,
                        currencyCode=None,
                        modelYear=cfg.model_year,
                        bodyStyle=cfg.body_style,
                        fuelType=cfg.fuel_type,
                        transmissionType=cfg.transmission_type,
                        drivetrain=cfg.drivetrain,
                        powerHp=cfg.power_hp,
                        torqueNm=cfg.torque_nm,
                        urbanConsumptionKmlX10=cfg.urban_consumption_kml_x10,
                        highwayConsumptionKmlX10=cfg.highway_consumption_kml_x10,
                        odometerKm=None,
                        tcoMonthlyMinor=None,
                        tcoNote="Configuração de catálogo sem preço anunciado (TCO requer valor).",
                    )
                )

        return CompareResponse(
            items=compared,
            comparisonNotes=[
                "Anúncios publicados (unidades reais) e configurações do catálogo técnico são "
                "identificados separadamente para evitar confundir ficha de referência com oferta.",
                "Campos ausentes permanecem indisponíveis sem preenchimento artificial.",
            ],
        )

    def list_favorites(self, user_id: str) -> list[FavoriteRead]:
        rows = self.conn.execute(
            """
            SELECT f.id, f.listing_id, f.created_at
            FROM favorites f
            WHERE f.user_id = ?
            ORDER BY f.created_at DESC
            """,
            (user_id,),
        ).fetchall()
        results: list[FavoriteRead] = []
        for r in rows:
            matched = self._query_listing_rows(listing_id=str(r[1]))
            if matched:
                results.append(
                    FavoriteRead(
                        id=str(r[0]),
                        listingId=str(r[1]),
                        listing=self._row_to_summary(tuple(matched[0])),
                        createdAt=str(r[2]),
                    )
                )
        return results

    def add_favorite(self, user_id: str, payload: FavoriteCreateRequest) -> FavoriteRead:
        matched = self._query_listing_rows(listing_id=payload.listing_id)
        if not matched or str(matched[0][6]) != "published":
            raise ResourceNotFoundError("Published listing not found.")

        existing = self.conn.execute(
            "SELECT id, created_at FROM favorites WHERE user_id = ? AND listing_id = ?",
            (user_id, payload.listing_id),
        ).fetchone()
        fav_id = str(existing[0]) if existing else str(uuid4())
        created_at = str(existing[1]) if existing else _utc_now()
        if not existing:
            def _ins() -> None:
                self.conn.execute(
                    "INSERT INTO favorites (id, user_id, listing_id, created_at) "
                    "VALUES (?, ?, ?, ?)",
                    (fav_id, user_id, payload.listing_id, created_at),
                )
                self.conn.commit()

            run_with_lock_retry(_ins)

        return FavoriteRead(
            id=fav_id,
            listingId=payload.listing_id,
            listing=self._row_to_summary(tuple(matched[0])),
            createdAt=created_at,
        )

    def remove_favorite(self, user_id: str, listing_id: str) -> None:
        def _del() -> None:
            self.conn.execute(
                "DELETE FROM favorites WHERE user_id = ? AND listing_id = ?",
                (user_id, listing_id),
            )
            self.conn.commit()

        run_with_lock_retry(_del)

    def list_saved_searches(self, user_id: str) -> list[SavedSearchRead]:
        rows = self.conn.execute(
            """
            SELECT id, label, query_text, filters_json, created_at
            FROM saved_searches
            WHERE user_id = ?
            ORDER BY created_at DESC
            """,
            (user_id,),
        ).fetchall()
        return [
            SavedSearchRead(
                id=str(r[0]),
                label=str(r[1]),
                queryText=str(r[2]),
                filters=json.loads(str(r[3])),
                createdAt=str(r[4]),
            )
            for r in rows
        ]

    def create_saved_search(
        self, user_id: str, payload: SavedSearchCreateRequest
    ) -> SavedSearchRead:
        search_id = str(uuid4())
        now = _utc_now()
        filters_json = json.dumps(payload.filters, ensure_ascii=False)

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO saved_searches (
                    id, user_id, label, query_text, filters_json, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    search_id,
                    user_id,
                    payload.label.strip(),
                    payload.query_text.strip(),
                    filters_json,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return SavedSearchRead(
            id=search_id,
            label=payload.label.strip(),
            queryText=payload.query_text.strip(),
            filters=payload.filters,
            createdAt=now,
        )
