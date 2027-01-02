"""Repositório SQL parametrizado do módulo AutoReport (Fase 4)."""

from __future__ import annotations

import hashlib
import json
import secrets
import time
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.config import get_settings
from app.core.database import run_with_lock_retry
from app.modules.autopassport.eligibility import evaluate_autoreport_eligibility
from app.modules.autoreport.engines import (
    analyze_odometer_timeline,
    analyze_price_history_and_market,
    build_negotiation_context,
    compute_autotrust_score,
    estimate_post_purchase_costs,
)
from app.modules.autoreport.pdf_builder import build_autoreport_pdf
from app.modules.autoreport.schemas import (
    AvailabilityCheckRead,
    AvailabilityCheckRequest,
    GenerateReportRequest,
    ReportAuthenticityRead,
    ReportDetailRead,
    ReportLibraryItemRead,
)
from app.modules.autostudio.storage import MediaStorage
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.vehicle_master.normalization import (
    IdentifierValidationError,
    validate_and_mask_identifier,
)


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


_SCOPE_CATEGORIES: list[str] = [
    "Identificação técnica e elegibilidade",
    "Histórico de quilometragem",
    "Fotos públicas anonimizadas",
    "Avarias e reparos (Antes e Depois)",
    "Passagens comerciais anonimizadas",
    "Manutenções, revisões e comprovantes",
    "Inspeções técnicas e medições",
    "Histórico de preços anunciados",
]
_LIMITATIONS_NOTICE = (
    "Cobertura sujeita às evidências registradas até a data de corte. "
    "Não expõe dados pessoais de antigos donos e não substitui inspeção física presencial."
)

# Rate limit in-memory anti-enumeração para consulta pública (20 req / 60s por chave)
_RATE_LIMIT_WINDOW_SEC = 60.0
_RATE_LIMIT_MAX_REQ = 20
_RATE_LIMIT_BUCKETS: dict[str, list[float]] = {}


def reset_rate_limit_cache() -> None:
    _RATE_LIMIT_BUCKETS.clear()


class RateLimitExceededError(Exception):
    """Lançada quando uma origem excede o limite de consultas públicas."""


def _hash_client_key(client_key: str) -> str:
    return hashlib.sha256((client_key or "unknown").encode("utf-8")).hexdigest()[:24]


def _check_rate_limit(client_key: str) -> None:
    now = time.monotonic()
    key_hash = _hash_client_key(client_key)
    bucket = [
        ts
        for ts in _RATE_LIMIT_BUCKETS.get(key_hash, [])
        if now - ts < _RATE_LIMIT_WINDOW_SEC
    ]
    if len(bucket) >= _RATE_LIMIT_MAX_REQ:
        _RATE_LIMIT_BUCKETS[key_hash] = bucket
        raise RateLimitExceededError(
            "Muitas consultas em sequência. Aguarde alguns segundos e tente novamente."
        )
    bucket.append(now)
    _RATE_LIMIT_BUCKETS[key_hash] = bucket


class AutoReportRepository:
    """Consulta segura, emissão congelada v1, patrocínio atômico, biblioteca e PDF A4."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn
        self.storage = MediaStorage(conn)

    def _is_admin(self, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND profile_type = 'admin' AND status = 'active'
            """,
            (user_id,),
        ).fetchone()
        return row is not None

    def _log_access(
        self,
        *,
        actor_user_id: str | None,
        action: str,
        outcome: str,
        report_id: str | None = None,
        vehicle_id: str | None = None,
        identifier_hash_prefix: str | None = None,
        client_key: str | None = None,
        commit: bool = False,
    ) -> None:
        self.conn.execute(
            """
            INSERT INTO report_access_logs (
                id, actor_user_id, action, report_id, vehicle_id,
                identifier_hash_prefix, client_key_hash, outcome, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid4()),
                actor_user_id,
                action,
                report_id,
                vehicle_id,
                identifier_hash_prefix[:12] if identifier_hash_prefix else None,
                _hash_client_key(client_key) if client_key else None,
                outcome,
                _utc_now(),
            ),
        )
        if commit:
            self.conn.commit()

    def _resolve_target_vehicle(
        self,
        *,
        identifier_value: str | None,
        identifier_type: str | None,
        listing_id: str | None,
    ) -> tuple[str | None, str | None, str | None, str | None]:
        """Retorna (vehicle_id, resolved_listing_id, masked_identifier, hash_prefix)."""
        if listing_id and listing_id.strip():
            lrow = self.conn.execute(
                """
                SELECT l.id, l.vehicle_id, vi.masked_value, vi.hmac_digest, vi.normalized_hash
                FROM listings l
                LEFT JOIN vehicle_identifiers vi ON vi.vehicle_id = l.vehicle_id
                WHERE l.id = ?
                LIMIT 1
                """,
                (listing_id.strip(),),
            ).fetchone()
            if lrow is None:
                return None, listing_id.strip(), None, None
            h_pref = str(lrow[3] or lrow[4] or "")[:12] or None
            return str(lrow[1]), str(lrow[0]), str(lrow[2] or "VIN/chassi protegido"), h_pref

        if identifier_value and identifier_value.strip():
            id_type = identifier_type or "vin_iso17"
            try:
                validated = validate_and_mask_identifier(identifier_value.strip(), id_type)
            except IdentifierValidationError as exc:
                raise BusinessRuleError(str(exc)) from exc
            row = self.conn.execute(
                """
                SELECT vi.vehicle_id, vi.masked_value
                FROM vehicle_identifiers vi
                WHERE vi.identifier_type = ?
                  AND (vi.hmac_digest = ? OR vi.normalized_hash = ?)
                LIMIT 1
                """,
                (validated.identifier_type, validated.hmac_digest, validated.normalized_hash),
            ).fetchone()
            h_pref = validated.hmac_digest[:12]
            if row is None:
                return None, None, validated.masked_value, h_pref
            vid = str(row[0])
            active_listing = self.conn.execute(
                """
                SELECT id FROM listings
                WHERE vehicle_id = ? AND status = 'published'
                ORDER BY report_sponsorship_enabled DESC, published_at DESC
                LIMIT 1
                """,
                (vid,),
            ).fetchone()
            return (
                vid,
                str(active_listing[0]) if active_listing else None,
                str(row[1] or validated.masked_value),
                h_pref,
            )

        raise BusinessRuleError("Informe o VIN/chassi ou o anúncio para consultar o relatório.")

    def _load_vehicle_summary(self, vehicle_id: str, masked_identifier: str) -> dict[str, Any]:
        row = self.conn.execute(
            """
            SELECT v.id, v.manufacture_year, v.model_year, v.origin_market_code,
                   v.sale_country_code, v.steering_position, v.steering_conversion_status,
                   v.exterior_color, v.interior_color,
                   mk.name, vm.name, trm.name
            FROM vehicles v
            LEFT JOIN vehicle_configurations vc ON vc.id = v.configuration_id
            LEFT JOIN trims trm ON trm.id = vc.trim_id
            LEFT JOIN model_years my ON my.id = trm.model_year_id
            LEFT JOIN generations gen ON gen.id = my.generation_id
            LEFT JOIN vehicle_models vm ON vm.id = gen.model_id
            LEFT JOIN makes mk ON mk.id = vm.make_id
            WHERE v.id = ?
            """,
            (vehicle_id,),
        ).fetchone()
        if row is None:
            return {
                "vehicleId": vehicle_id,
                "vehicleLabel": "Veículo registrado",
                "maskedIdentifier": masked_identifier,
            }
        label = (
            f"{row[9]} {row[10]} · {row[11]}"
            if row[9] and row[10]
            else f"Veículo {row[1]}/{row[2]}"
        )
        return {
            "vehicleId": str(row[0]),
            "vehicleLabel": label,
            "manufactureYear": int(row[1]) if row[1] is not None else None,
            "modelYear": int(row[2]) if row[2] is not None else None,
            "originMarketCode": str(row[3]) if row[3] is not None else None,
            "saleCountryCode": str(row[4]) if row[4] is not None else None,
            "steeringPosition": str(row[5]) if row[5] is not None else None,
            "steeringConversionStatus": str(row[6]) if row[6] is not None else None,
            "exteriorColor": str(row[7]) if row[7] is not None else None,
            "interiorColor": str(row[8]) if row[8] is not None else None,
            "maskedIdentifier": masked_identifier,
        }

    def _get_sponsorship_info(self, listing_id: str | None) -> tuple[bool, int | None]:
        if not listing_id:
            return False, None
        row = self.conn.execute(
            """
            SELECT l.report_sponsorship_enabled, l.report_sponsorship_max_reports,
                   s.max_reports, s.consumed_reports, s.status
            FROM listings l
            LEFT JOIN listing_report_sponsorships s ON s.listing_id = l.id
            WHERE l.id = ?
            """,
            (listing_id,),
        ).fetchone()
        if row is None or not bool(row[0]):
            return False, None
        if row[4] is None:
            max_r = int(row[1]) if row[1] is not None else None
            return True, max_r
        if str(row[4]) != "active":
            return False, 0
        max_r = int(row[2]) if row[2] is not None else None
        consumed = int(row[3] or 0)
        if max_r is not None:
            remaining = max(0, max_r - consumed)
            return remaining > 0, remaining
        return True, None

    def check_availability(
        self,
        payload: AvailabilityCheckRequest,
        *,
        actor_user_id: str | None = None,
        client_key: str = "unknown",
    ) -> AvailabilityCheckRead:
        _check_rate_limit(client_key)
        settings = get_settings()
        vehicle_id, resolved_listing_id, masked_id, h_pref = self._resolve_target_vehicle(
            identifier_value=payload.identifier_value,
            identifier_type=payload.identifier_type,
            listing_id=payload.listing_id,
        )

        if vehicle_id is None:
            self._log_access(
                actor_user_id=actor_user_id,
                action="availability_check",
                outcome="not_found",
                identifier_hash_prefix=h_pref,
                client_key=client_key,
                commit=True,
            )
            return AvailabilityCheckRead(
                available=False,
                eligibilityStatus="not_found",
                reason=(
                    "Ainda não há histórico suficiente para este veículo na plataforma. "
                    "Nenhuma cobrança foi realizada."
                ),
                maskedIdentifier=masked_id,
                vehicleLabel=None,
                manufactureYear=None,
                modelYear=None,
                sponsoredBySeller=False,
                sponsorshipRemaining=None,
                paywallEnabled=settings.autoreport_paywall_enabled,
                priceLabel=(
                    "Gratuito (modo inicial)"
                    if not settings.autoreport_paywall_enabled
                    else "Sob consulta"
                ),
                scopeCategories=_SCOPE_CATEGORIES,
                limitationsNotice=_LIMITATIONS_NOTICE,
                listingId=resolved_listing_id,
            )

        elig = evaluate_autoreport_eligibility(self.conn, vehicle_id)
        summary = self._load_vehicle_summary(vehicle_id, masked_id or "VIN/chassi protegido")
        sponsored, remaining = self._get_sponsorship_info(resolved_listing_id)

        self._log_access(
            actor_user_id=actor_user_id,
            action="availability_check",
            outcome=elig.status,
            vehicle_id=vehicle_id,
            identifier_hash_prefix=h_pref,
            client_key=client_key,
            commit=True,
        )

        if sponsored:
            price_label = "Oferecido pelo vendedor"
        elif not settings.autoreport_paywall_enabled:
            price_label = "Gratuito (modo inicial)"
        else:
            price_label = "Cobrança individual configurável"

        return AvailabilityCheckRead(
            available=elig.eligible,
            eligibilityStatus=elig.status,
            reason=elig.reason,
            maskedIdentifier=masked_id,
            vehicleLabel=str(summary.get("vehicleLabel") or ""),
            manufactureYear=summary.get("manufactureYear"),
            modelYear=summary.get("modelYear"),
            sponsoredBySeller=sponsored,
            sponsorshipRemaining=remaining,
            paywallEnabled=settings.autoreport_paywall_enabled,
            priceLabel=price_label,
            scopeCategories=_SCOPE_CATEGORIES,
            limitationsNotice=_LIMITATIONS_NOTICE,
            listingId=resolved_listing_id,
        )

    def _build_frozen_dataset(
        self, vehicle_id: str, vehicle_summary: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        odos = [
            {
                "readingKm": int(r[0]),
                "rawValue": int(r[1]) if r[1] is not None else None,
                "originalUnit": str(r[2] or "km"),
                "recordedAt": str(r[3]),
                "evidenceLevel": str(r[4]),
                "sourceLabel": str(r[5]),
                "rollbackReviewFlagged": bool(r[6]),
                "reviewNote": str(r[7]) if r[7] is not None else None,
            }
            for r in self.conn.execute(
                """
                SELECT reading_km, raw_value, original_unit, recorded_at,
                       evidence_level, source_label, rollback_review_flagged, review_note
                FROM odometer_records
                WHERE vehicle_id = ?
                ORDER BY recorded_at ASC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        passages = [
            {
                "passageType": str(r[0]),
                "countryCode": str(r[1]),
                "regionGeneralized": str(r[2]) if r[2] is not None else None,
                "startedAt": str(r[3]),
                "endedAt": str(r[4]) if r[4] is not None else None,
                "endReason": str(r[5]) if r[5] is not None else None,
                "startOdometerKm": int(r[6]) if r[6] is not None else None,
                "endOdometerKm": int(r[7]) if r[7] is not None else None,
                "evidenceLevel": str(r[8]),
                "status": str(r[9]),
            }
            for r in self.conn.execute(
                """
                SELECT passage_type, country_code, region_generalized, started_at,
                       ended_at, end_reason, start_odometer_km, end_odometer_km,
                       evidence_level, status
                FROM vehicle_commercial_passages
                WHERE vehicle_id = ?
                ORDER BY started_at ASC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        # Somente fotos públicas anonimizadas (nunca original_private)
        photos = [
            {
                "id": str(r[0]),
                "mediaVersionId": str(r[1]),
                "captureStepCode": str(r[2]),
                "capturedAt": str(r[3]),
                "plateAnonymized": bool(r[4]),
                "isVirtualEnvironment": bool(r[5]),
            }
            for r in self.conn.execute(
                """
                SELECT vph.id, vph.media_version_id, vph.capture_step_code,
                       vph.captured_at, vph.plate_anonymized, vph.is_virtual_environment
                FROM vehicle_photo_history vph
                JOIN media_versions mv ON mv.id = vph.media_version_id
                WHERE vph.vehicle_id = ?
                  AND vph.status = 'active'
                  AND mv.version_kind != 'original_private'
                ORDER BY vph.captured_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        damages = [
            {
                "id": str(r[0]),
                "componentZone": str(r[1]),
                "damageType": str(r[2]),
                "severity": str(r[3]),
                "status": str(r[4]),
                "notes": str(r[5]) if r[5] is not None else None,
                "observedAt": str(r[6]),
                "isRepaired": bool(r[7]) if r[7] is not None else False,
                "beforePhotoHistoryId": str(r[8]) if r[8] is not None else None,
                "afterPhotoHistoryId": str(r[9]) if r[9] is not None else None,
            }
            for r in self.conn.execute(
                """
                SELECT id, component_zone, damage_type, severity, status, notes,
                       observed_at, is_repaired, before_photo_history_id, after_photo_history_id
                FROM vehicle_damage_records
                WHERE vehicle_id = ?
                ORDER BY observed_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        maints = [
            {
                "title": str(r[0]),
                "category": str(r[1]),
                "performedAt": str(r[2]),
                "odometerKm": int(r[3]) if r[3] is not None else None,
                "evidenceLevel": str(r[4]),
                "notes": str(r[5]) if r[5] is not None else None,
            }
            for r in self.conn.execute(
                """
                SELECT title, category, performed_at, odometer_km, evidence_level, notes
                FROM maintenance_records
                WHERE vehicle_id = ?
                ORDER BY performed_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        insp_rows = self.conn.execute(
            """
            SELECT id, inspection_type, country_code, odometer_km, summary,
                   evidence_level, performed_at
            FROM vehicle_inspections
            WHERE vehicle_id = ? AND status = 'active'
            ORDER BY performed_at DESC
            """,
            (vehicle_id,),
        ).fetchall()
        inspections: list[dict[str, Any]] = []
        for ir in insp_rows:
            meas = [
                {
                    "componentKey": str(m[0]),
                    "metricType": str(m[1]),
                    "measuredValue": str(m[2]),
                    "unit": str(m[3]),
                }
                for m in self.conn.execute(
                    """
                    SELECT component_key, metric_type, measured_value, unit
                    FROM vehicle_inspection_measurements
                    WHERE inspection_id = ?
                    ORDER BY created_at ASC
                    """,
                    (str(ir[0]),),
                ).fetchall()
            ]
            inspections.append(
                {
                    "inspectionType": str(ir[1]),
                    "countryCode": str(ir[2]),
                    "odometerKm": int(ir[3]) if ir[3] is not None else None,
                    "summary": str(ir[4]),
                    "evidenceLevel": str(ir[5]),
                    "performedAt": str(ir[6]),
                    "measurements": meas,
                }
            )
        prices = [
            {
                "version": int(r[0]),
                "triggerEvent": str(r[1]),
                "status": str(r[2]),
                "amountMinor": int(r[3]),
                "currencyCode": str(r[4]),
                "countryCode": str(r[5]),
                "effectiveAt": str(r[6]),
            }
            for r in self.conn.execute(
                """
                SELECT version, trigger_event, status, amount_minor,
                       currency_code, country_code, effective_at
                FROM listing_snapshots
                WHERE vehicle_id = ?
                ORDER BY effective_at ASC, version ASC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        docs_summary = [
            {
                "documentCategory": str(r[0]),
                "mimeType": str(r[1]),
                "byteSize": int(r[2]),
                "createdAt": str(r[3]),
            }
            for r in self.conn.execute(
                """
                SELECT document_category, mime_type, byte_size, created_at
                FROM vehicle_documents
                WHERE vehicle_id = ? AND status = 'active'
                ORDER BY created_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]

        # Último snapshot para obter estado dos pneus informado
        snap_row = self.conn.execute(
            """
            SELECT front_tires_condition, rear_tires_condition, no_damages_declared
            FROM listing_snapshots
            WHERE vehicle_id = ?
            ORDER BY effective_at DESC, version DESC
            LIMIT 1
            """,
            (vehicle_id,),
        ).fetchone()
        latest_snapshot = (
            {
                "frontTiresCondition": str(snap_row[0]) if snap_row[0] is not None else None,
                "rearTiresCondition": str(snap_row[1]) if snap_row[1] is not None else None,
                "noDamagesDeclared": bool(snap_row[2]) if snap_row[2] is not None else False,
            }
            if snap_row is not None
            else None
        )

        # Pares de comparação fotográfica (Antes/Depois de reparos + evolução por ângulo)
        photo_by_id = {str(p["id"]): p for p in photos}
        photo_comparisons: list[dict[str, Any]] = []
        for dmg in damages:
            b_id = dmg.get("beforePhotoHistoryId")
            a_id = dmg.get("afterPhotoHistoryId")
            if (
                dmg.get("isRepaired")
                and b_id
                and a_id
                and b_id in photo_by_id
                and a_id in photo_by_id
            ):
                b_ph = photo_by_id[str(b_id)]
                a_ph = photo_by_id[str(a_id)]
                photo_comparisons.append(
                    {
                        "kind": "damage_repair_pair",
                        "label": f"Reparo documentado: {dmg.get('damageType')}",
                        "componentZone": dmg.get("componentZone"),
                        "beforeMediaVersionId": b_ph["mediaVersionId"],
                        "beforeDate": str(b_ph["capturedAt"])[:10],
                        "afterMediaVersionId": a_ph["mediaVersionId"],
                        "afterDate": str(a_ph["capturedAt"])[:10],
                        "notes": dmg.get("notes"),
                    }
                )
        steps_grouped: dict[str, list[dict[str, Any]]] = {}
        for ph in photos:
            step = str(ph.get("captureStepCode") or "")
            if step and step != "damages":
                steps_grouped.setdefault(step, []).append(ph)
        for step, items in steps_grouped.items():
            if len(items) >= 2:
                ordered_ph = sorted(items, key=lambda x: str(x.get("capturedAt") or ""))
                if ordered_ph[0]["mediaVersionId"] != ordered_ph[-1]["mediaVersionId"]:
                    photo_comparisons.append(
                        {
                            "kind": "angle_evolution",
                            "label": f"Evolução do ângulo: {step}",
                            "componentZone": "exterior_panel",
                            "beforeMediaVersionId": ordered_ph[0]["mediaVersionId"],
                            "beforeDate": str(ordered_ph[0]["capturedAt"])[:10],
                            "afterMediaVersionId": ordered_ph[-1]["mediaVersionId"],
                            "afterDate": str(ordered_ph[-1]["capturedAt"])[:10],
                            "notes": "Comparação temporal entre registros públicos anonimizados.",
                        }
                    )

        v_sum = vehicle_summary or {"vehicleId": vehicle_id}
        odometer_analysis = analyze_odometer_timeline(odos)
        autotrust = compute_autotrust_score(
            vehicle_summary=v_sum,
            odometer_analysis=odometer_analysis,
            photos=photos,
            damages=damages,
            maints=maints,
            docs=docs_summary,
            inspections=inspections,
        )
        cost_forecast = estimate_post_purchase_costs(
            vehicle_summary=v_sum,
            odometer_analysis=odometer_analysis,
            latest_snapshot=latest_snapshot,
            damages=damages,
            maints=maints,
        )
        price_analysis = analyze_price_history_and_market(
            self.conn, vehicle_id, prices, v_sum
        )
        negotiation_ctx = build_negotiation_context(
            price_analysis=price_analysis,
            cost_forecast=cost_forecast,
            odometer_analysis=odometer_analysis,
            damages=damages,
            latest_snapshot=latest_snapshot,
            maints=maints,
            docs=docs_summary,
        )

        return {
            "odometerRecords": odos,
            "passages": passages,
            "photoHistory": photos,
            "photoComparisons": photo_comparisons,
            "damages": damages,
            "maintenanceRecords": maints,
            "inspections": inspections,
            "priceHistory": prices,
            "documentsSummary": docs_summary,
            "latestSnapshot": latest_snapshot,
            "odometerAnalysis": odometer_analysis,
            "autoTrust": autotrust,
            "costForecast": cost_forecast,
            "priceAnalysis": price_analysis,
            "negotiationContext": negotiation_ctx,
            "coverage": {
                "odometerCount": len(odos),
                "passagesCount": len(passages),
                "photosCount": len(photos),
                "damagesCount": len(damages),
                "maintenanceCount": len(maints),
                "inspectionsCount": len(inspections),
                "pricePointsCount": len(prices),
                "documentsCount": len(docs_summary),
            },
        }

    def _count_newer_events(self, vehicle_id: str, cutoff_at: str) -> int:
        c1 = int(
            self.conn.execute(
                "SELECT COUNT(*) FROM odometer_records WHERE vehicle_id = ? AND created_at > ?",
                (vehicle_id, cutoff_at),
            ).fetchone()[0]
            or 0
        )
        c2 = int(
            self.conn.execute(
                "SELECT COUNT(*) FROM listing_snapshots WHERE vehicle_id = ? AND created_at > ?",
                (vehicle_id, cutoff_at),
            ).fetchone()[0]
            or 0
        )
        c3 = int(
            self.conn.execute(
                "SELECT COUNT(*) FROM vehicle_history_events "
                "WHERE vehicle_id = ? AND status = 'active' AND created_at > ?",
                (vehicle_id, cutoff_at),
            ).fetchone()[0]
            or 0
        )
        return c1 + c2 + c3

    def _consume_sponsorship_atomic(
        self, listing_id: str, vehicle_id: str, now: str
    ) -> bool:
        lrow = self.conn.execute(
            """
            SELECT owner_user_id, organization_id, report_sponsorship_enabled,
                   report_sponsorship_max_reports
            FROM listings
            WHERE id = ?
            """,
            (listing_id,),
        ).fetchone()
        if lrow is None or not bool(lrow[2]):
            return False

        sponsor_user_id = str(lrow[0])
        org_id = str(lrow[1]) if lrow[1] is not None else None
        max_reports = int(lrow[3]) if lrow[3] is not None else None

        self.conn.execute(
            """
            INSERT OR IGNORE INTO listing_report_sponsorships (
                id, listing_id, vehicle_id, sponsor_user_id, organization_id,
                max_reports, consumed_reports, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)
            """,
            (str(uuid4()), listing_id, vehicle_id, sponsor_user_id, org_id, max_reports, now, now),
        )
        cur = self.conn.execute(
            """
            UPDATE listing_report_sponsorships
            SET consumed_reports = consumed_reports + 1,
                status = CASE
                    WHEN max_reports IS NOT NULL AND (consumed_reports + 1) >= max_reports
                    THEN 'exhausted'
                    ELSE 'active'
                END,
                updated_at = ?
            WHERE listing_id = ?
              AND status = 'active'
              AND (max_reports IS NULL OR consumed_reports < max_reports)
            """,
            (now, listing_id),
        )
        return bool(cur.rowcount and cur.rowcount > 0)

    def _load_photo_bytes_for_pdf(self, photos: list[dict[str, Any]]) -> dict[str, bytes]:
        result: dict[str, bytes] = {}
        for ph in photos[:9]:
            ver_id = str(ph.get("mediaVersionId") or "")
            if not ver_id:
                continue
            vrow = self.conn.execute(
                "SELECT storage_key, version_kind FROM media_versions WHERE id = ?",
                (ver_id,),
            ).fetchone()
            if vrow is None or str(vrow[1]) == "original_private":
                continue
            raw = self.storage.get_bytes(str(vrow[0]))
            if raw:
                result[ver_id] = raw
        return result

    def generate_report(
        self,
        user_id: str,
        payload: GenerateReportRequest,
        *,
        client_key: str = "unknown",
    ) -> ReportDetailRead:
        settings = get_settings()
        if payload.idempotency_key:
            existing_order = self.conn.execute(
                """
                SELECT vr.id FROM report_orders ro
                JOIN vehicle_reports vr ON vr.order_id = ro.id
                WHERE ro.idempotency_key = ? AND ro.user_id = ?
                LIMIT 1
                """,
                (payload.idempotency_key, user_id),
            ).fetchone()
            if existing_order is not None:
                return self.get_report_detail(user_id, str(existing_order[0]))

        vehicle_id, resolved_listing_id, masked_id, h_pref = self._resolve_target_vehicle(
            identifier_value=payload.identifier_value,
            identifier_type=payload.identifier_type,
            listing_id=payload.listing_id,
        )
        if vehicle_id is None:
            raise ResourceNotFoundError(
                "Ainda não há registros suficientes para gerar o relatório deste veículo."
            )

        elig = evaluate_autoreport_eligibility(self.conn, vehicle_id)
        if not elig.eligible:
            raise BusinessRuleError(elig.reason)

        now = _utc_now()
        report_id = str(uuid4())
        order_id = str(uuid4())
        ent_id = str(uuid4())
        report_code = f"AR-{datetime.now(UTC).strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
        auth_token = secrets.token_urlsafe(18)
        idem_key = payload.idempotency_key or f"ar-{user_id}-{vehicle_id}-{uuid4()}"

        summary = self._load_vehicle_summary(vehicle_id, masked_id or "VIN/chassi protegido")
        dataset = self._build_frozen_dataset(vehicle_id, summary)

        sponsored = False
        access_mode = "free_beta"
        if resolved_listing_id:
            # Verifica disponibilidade de patrocínio antes da transação
            sponsored_preview, _ = self._get_sponsorship_info(resolved_listing_id)
            if not sponsored_preview and settings.autoreport_paywall_enabled:
                raise BusinessRuleError(
                    "Cobrança real de AutoReport ainda não está habilitada nesta etapa."
                )
        elif settings.autoreport_paywall_enabled:
            raise BusinessRuleError(
                "Cobrança real de AutoReport ainda não está habilitada nesta etapa."
            )

        photo_bytes_map = self._load_photo_bytes_for_pdf(dataset.get("photoHistory") or [])

        def _commit_report() -> bool:
            used_sponsorship = False
            if resolved_listing_id:
                used_sponsorship = self._consume_sponsorship_atomic(
                    resolved_listing_id, vehicle_id, now
                )
            chosen_mode = "sponsored_by_seller" if used_sponsorship else access_mode

            pdf_bytes = build_autoreport_pdf(
                report_code=report_code,
                authenticity_token=auth_token,
                cutoff_at=now,
                masked_identifier=masked_id or "VIN/chassi protegido",
                vehicle_summary=summary,
                dataset=dataset,
                sponsored_by_seller=used_sponsorship,
                photo_bytes_map=photo_bytes_map,
            )
            pdf_sha256 = hashlib.sha256(pdf_bytes).hexdigest()
            pdf_key = f"private/reports/{report_id}/{report_code}.pdf"
            self.storage.put_bytes(
                storage_key=pdf_key,
                storage_scope="private_report_pdf",
                mime_type="application/pdf",
                content=pdf_bytes,
                persist_to_db=True,
            )

            self.conn.execute(
                """
                INSERT INTO report_orders (
                    id, user_id, organization_id, vehicle_id, listing_id,
                    access_mode, amount_minor, currency_code, status,
                    idempotency_key, created_at, updated_at
                ) VALUES (?, ?, NULL, ?, ?, ?, 0, 'BRL', 'completed', ?, ?, ?)
                """,
                (
                    order_id,
                    user_id,
                    vehicle_id,
                    resolved_listing_id,
                    chosen_mode,
                    idem_key,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO vehicle_reports (
                    id, report_code, authenticity_token, vehicle_id, listing_id,
                    order_id, version_number, pipeline_version, access_mode,
                    sponsored_by_listing_id, cutoff_at, masked_identifier,
                    vehicle_summary_json, dataset_json, pdf_storage_key,
                    pdf_sha256, status, created_at
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, 1, 'autoreport-v2.0', ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?
                )
                """,
                (
                    report_id,
                    report_code,
                    auth_token,
                    vehicle_id,
                    resolved_listing_id,
                    order_id,
                    chosen_mode,
                    resolved_listing_id if used_sponsorship else None,
                    now,
                    masked_id or "VIN/chassi protegido",
                    json.dumps(summary, ensure_ascii=False),
                    json.dumps(dataset, ensure_ascii=False),
                    pdf_key,
                    pdf_sha256,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO report_entitlements (
                    id, report_id, user_id, organization_id, order_id,
                    access_type, status, granted_at, revoked_at
                ) VALUES (?, ?, ?, NULL, ?, ?, 'active', ?, NULL)
                """,
                (ent_id, report_id, user_id, order_id, chosen_mode, now),
            )
            self._log_access(
                actor_user_id=user_id,
                action="generate_report",
                outcome="succeeded",
                report_id=report_id,
                vehicle_id=vehicle_id,
                identifier_hash_prefix=h_pref,
                client_key=client_key,
                commit=False,
            )
            self.conn.commit()
            return used_sponsorship

        sponsored = run_with_lock_retry(_commit_report)
        _ = sponsored
        return self.get_report_detail(user_id, report_id)

    def _assert_report_access(self, user_id: str, report_id: str) -> tuple[Any, ...]:
        row = self.conn.execute(
            """
            SELECT vr.id, vr.report_code, vr.authenticity_token, vr.vehicle_id,
                   vr.listing_id, vr.version_number, vr.pipeline_version,
                   vr.access_mode, vr.sponsored_by_listing_id, vr.cutoff_at,
                   vr.masked_identifier, vr.vehicle_summary_json, vr.dataset_json,
                   vr.pdf_storage_key, vr.status, vr.created_at
            FROM vehicle_reports vr
            WHERE vr.id = ?
            """,
            (report_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Relatório não encontrado.")
        ent = self.conn.execute(
            """
            SELECT access_type FROM report_entitlements
            WHERE report_id = ? AND user_id = ? AND status = 'active'
            LIMIT 1
            """,
            (report_id, user_id),
        ).fetchone()
        if ent is None and not self._is_admin(user_id):
            raise PermissionDeniedError("Você não tem permissão para acessar este relatório.")
        return tuple(row)

    def list_my_reports(
        self,
        user_id: str,
        *,
        query: str | None = None,
        access_type: str | None = None,
    ) -> list[ReportLibraryItemRead]:
        rows = self.conn.execute(
            """
            SELECT vr.id, vr.report_code, vr.version_number, re.access_type,
                   vr.sponsored_by_listing_id, vr.status, vr.cutoff_at,
                   vr.masked_identifier, vr.vehicle_summary_json, vr.vehicle_id,
                   vr.listing_id, vr.created_at
            FROM report_entitlements re
            JOIN vehicle_reports vr ON vr.id = re.report_id
            WHERE re.user_id = ? AND re.status = 'active'
            ORDER BY vr.created_at DESC
            """,
            (user_id,),
        ).fetchall()
        q = (query or "").strip().lower()
        items: list[ReportLibraryItemRead] = []
        for r in rows:
            acc = str(r[3])
            if access_type and acc != access_type:
                continue
            summary = json.loads(str(r[8]))
            v_label = str(summary.get("vehicleLabel") or "Veículo")
            if (
                q
                and q not in v_label.lower()
                and q not in str(r[1]).lower()
                and q not in str(r[7]).lower()
            ):
                continue
            newer = self._count_newer_events(str(r[9]), str(r[6]))
            items.append(
                ReportLibraryItemRead(
                    id=str(r[0]),
                    reportCode=str(r[1]),
                    versionNumber=int(r[2]),
                    accessType=acc,
                    sponsoredBySeller=r[4] is not None,
                    status=str(r[5]),
                    cutoffAt=str(r[6]),
                    maskedIdentifier=str(r[7]),
                    vehicleLabel=v_label,
                    manufactureYear=summary.get("manufactureYear"),
                    modelYear=summary.get("modelYear"),
                    listingId=str(r[10]) if r[10] is not None else None,
                    hasNewerEvents=newer > 0,
                    createdAt=str(r[11]),
                )
            )
        return items

    def get_report_detail(self, user_id: str, report_id: str) -> ReportDetailRead:
        row = self._assert_report_access(user_id, report_id)
        vehicle_id = str(row[3])
        cutoff_at = str(row[9])
        newer_cnt = self._count_newer_events(vehicle_id, cutoff_at)
        self._log_access(
            actor_user_id=user_id,
            action="view_report",
            outcome="succeeded",
            report_id=report_id,
            vehicle_id=vehicle_id,
            commit=True,
        )
        return ReportDetailRead(
            id=str(row[0]),
            reportCode=str(row[1]),
            authenticityToken=str(row[2]),
            versionNumber=int(row[5]),
            pipelineVersion=str(row[6]),
            accessType=str(row[7]),
            sponsoredBySeller=row[8] is not None,
            status=str(row[14]),
            cutoffAt=cutoff_at,
            maskedIdentifier=str(row[10]),
            vehicleSummary=json.loads(str(row[11])),
            dataset=json.loads(str(row[12])),
            hasNewerEvents=newer_cnt > 0,
            newerEventsCount=newer_cnt,
            pdfAvailable=bool(row[13]),
            disclaimer=_LIMITATIONS_NOTICE,
            createdAt=str(row[15]),
        )

    def read_report_pdf(self, user_id: str, report_id: str) -> tuple[bytes, str]:
        row = self._assert_report_access(user_id, report_id)
        storage_key = str(row[13]) if row[13] else None
        if not storage_key:
            raise ResourceNotFoundError("PDF não disponível para este relatório.")
        data = self.storage.get_bytes(storage_key)
        if data is None:
            raise ResourceNotFoundError("Arquivo PDF não encontrado no armazenamento.")
        self._log_access(
            actor_user_id=user_id,
            action="download_pdf",
            outcome="succeeded",
            report_id=report_id,
            vehicle_id=str(row[3]),
            commit=True,
        )
        return data, f"{row[1]}.pdf"

    def read_report_photo(
        self, user_id: str, report_id: str, media_version_id: str
    ) -> tuple[bytes, str]:
        row = self._assert_report_access(user_id, report_id)
        dataset = json.loads(str(row[12]))
        allowed_ids = {
            str(ph.get("mediaVersionId")) for ph in (dataset.get("photoHistory") or [])
        }
        if media_version_id not in allowed_ids:
            raise PermissionDeniedError("Foto não pertence a este relatório.")
        vrow = self.conn.execute(
            "SELECT storage_key, mime_type, version_kind FROM media_versions WHERE id = ?",
            (media_version_id,),
        ).fetchone()
        if vrow is None or str(vrow[2]) == "original_private":
            raise PermissionDeniedError("Acesso não permitido a originais privados.")
        data = self.storage.get_bytes(str(vrow[0]))
        if data is None:
            raise ResourceNotFoundError("Conteúdo da foto não encontrado.")
        return data, str(vrow[1])

    def verify_authenticity(self, authenticity_token: str) -> ReportAuthenticityRead:
        token = (authenticity_token or "").strip()
        if len(token) < 8:
            return ReportAuthenticityRead(
                valid=False,
                notice="Token de autenticidade inválido.",
            )
        row = self.conn.execute(
            """
            SELECT report_code, cutoff_at, masked_identifier, pipeline_version, status
            FROM vehicle_reports
            WHERE authenticity_token = ?
            LIMIT 1
            """,
            (token,),
        ).fetchone()
        if row is None:
            return ReportAuthenticityRead(
                valid=False,
                notice="Nenhum relatório encontrado para este token de verificação.",
            )
        return ReportAuthenticityRead(
            valid=True,
            reportCode=str(row[0]),
            cutoffAt=str(row[1]),
            maskedIdentifier=str(row[2]),
            pipelineVersion=str(row[3]),
            status=str(row[4]),
            notice=(
                "Documento autêntico emitido pela AutoPlatform. "
                "Dados privados permanecem protegidos."
            ),
        )
