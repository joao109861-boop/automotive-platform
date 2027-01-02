"""Repositório SQL do módulo AutoTrade Intelligence (Fase 6)."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from app.core.config import get_settings
from app.core.database import run_with_lock_retry
from app.modules.autoreport.engines import (
    analyze_odometer_timeline,
    analyze_price_history_and_market,
    compute_autotrust_score,
)
from app.modules.autotrade.schemas import (
    AutoTradeAccessMode,
    AutoTradeDeleteRead,
    AutoTradeEvaluateRequest,
    AutoTradeEvaluationRead,
    AutoTradePurpose,
    AutoTradeVerdict,
    AutoTradeVisibility,
    CurrencyCode,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.vehicle_master.normalization import (
    IdentifierValidationError,
    validate_and_mask_identifier,
)

_DISCLAIMER = (
    "Análise referencial e determinística: não constitui oferta de crédito, garantia de "
    "liquidez nem avaliação mecânica presencial. Consulte o AutoReport e faça inspeção física."
)
_ACTIVE_PLAN_MODES = ("included", "unlimited", "quota", "custom")


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _score_band(score: int | None) -> str | None:
    if score is None:
        return None
    if score >= 80:
        return "high_transparency"
    if score >= 60:
        return "good_transparency"
    if score >= 40:
        return "partial_transparency"
    return "limited_transparency"


class AutoTradeRepository:
    """Avaliação determinística de aquisição/margem com isolamento e paywall configurável."""

    def __init__(self, conn: Any, settings: Any | None = None) -> None:
        self.conn = conn
        self.settings = settings if settings is not None else get_settings()

    def _is_admin(self, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND profile_type = 'admin' AND status = 'active'
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return row is not None

    def _is_org_member(self, user_id: str, organization_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM memberships
            WHERE user_id = ? AND organization_id = ? AND status = 'active'
            LIMIT 1
            """,
            (user_id, organization_id),
        ).fetchone()
        return row is not None

    def _assert_autotrade_access(
        self,
        user_id: str,
        organization_id: str | None = None,
    ) -> AutoTradeAccessMode:
        if not self.settings.autotrade_paywall_enabled:
            return "free_beta"
        if self._is_admin(user_id):
            return "admin_override"

        now_iso = _utc_now()
        if organization_id:
            row = self.conn.execute(
                """
                SELECT 1
                FROM subscriptions s
                JOIN plan_features pf ON pf.plan_code = s.plan_code
                WHERE (s.user_id = ? OR s.organization_id = ?)
                  AND s.status = 'active'
                  AND (s.expires_at IS NULL OR s.expires_at >= ?)
                  AND pf.feature_key = 'autotrade_intelligence'
                  AND pf.access_mode IN ('included', 'unlimited', 'quota', 'custom')
                LIMIT 1
                """,
                (user_id, organization_id, now_iso),
            ).fetchone()
        else:
            row = self.conn.execute(
                """
                SELECT 1
                FROM subscriptions s
                JOIN plan_features pf ON pf.plan_code = s.plan_code
                WHERE s.user_id = ?
                  AND s.status = 'active'
                  AND (s.expires_at IS NULL OR s.expires_at >= ?)
                  AND pf.feature_key = 'autotrade_intelligence'
                  AND pf.access_mode IN ('included', 'unlimited', 'quota', 'custom')
                LIMIT 1
                """,
                (user_id, now_iso),
            ).fetchone()

        if row is not None:
            return "plan_included"

        raise PermissionDeniedError(
            "AutoTrade Intelligence requer um plano com o recurso 'autotrade_intelligence' "
            "habilitado."
        )

    def _resolve_vehicle_context(
        self,
        identifier_value: str,
        identifier_type: str | None,
    ) -> dict[str, Any] | None:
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
        if row is None:
            return {
                "found": False,
                "vehicleId": None,
                "maskedIdentifier": validated.masked_value,
            }

        vid = str(row[0])
        masked = str(row[1] or validated.masked_value)

        vrow = self.conn.execute(
            """
            SELECT v.id, v.configuration_id, v.manufacture_year, v.model_year,
                   v.origin_market_code, v.sale_country_code,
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
            (vid,),
        ).fetchone()

        make_name = str(vrow[8]) if vrow and vrow[8] else None
        model_name = str(vrow[9]) if vrow and vrow[9] else None
        trim_name = str(vrow[10]) if vrow and vrow[10] else None
        if make_name and model_name:
            label = f"{make_name} {model_name}" + (f" · {trim_name}" if trim_name else "")
        elif vrow:
            label = f"Veículo {vrow[2]}/{vrow[3]}"
        else:
            label = "Veículo registrado"

        vehicle_summary: dict[str, Any] = {
            "vehicleId": vid,
            "vehicleLabel": label,
            "manufactureYear": int(vrow[2]) if vrow and vrow[2] is not None else None,
            "modelYear": int(vrow[3]) if vrow and vrow[3] is not None else None,
            "originMarketCode": str(vrow[4]) if vrow and vrow[4] is not None else None,
            "saleCountryCode": str(vrow[5]) if vrow and vrow[5] is not None else "BR",
            "exteriorColor": str(vrow[6]) if vrow and vrow[6] is not None else None,
            "interiorColor": str(vrow[7]) if vrow and vrow[7] is not None else None,
            "maskedIdentifier": masked,
        }

        rep_row = self.conn.execute(
            """
            SELECT id FROM vehicle_reports
            WHERE vehicle_id = ? AND status = 'ready'
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (vid,),
        ).fetchone()

        odo_records = [
            {
                "readingKm": int(r[0]),
                "rawValue": int(r[1]) if r[1] is not None else None,
                "originalUnit": str(r[2] or "km"),
                "recordedAt": str(r[3]),
                "evidenceLevel": str(r[4] or "declared"),
                "sourceLabel": str(r[5] or "Registro"),
                "rollbackReviewFlagged": bool(r[6]),
            }
            for r in self.conn.execute(
                """
                SELECT reading_km, raw_value, original_unit, recorded_at,
                       evidence_level, source_label, rollback_review_flagged
                FROM odometer_records
                WHERE vehicle_id = ?
                ORDER BY recorded_at ASC
                """,
                (vid,),
            ).fetchall()
        ]
        photos = [
            {
                "captureStepCode": str(r[0]),
                "plateAnonymized": bool(r[1]),
            }
            for r in self.conn.execute(
                """
                SELECT capture_step_code, plate_anonymized
                FROM vehicle_photo_history
                WHERE vehicle_id = ? AND status = 'active'
                """,
                (vid,),
            ).fetchall()
        ]
        damages = [
            {
                "isRepaired": bool(r[0]),
                "componentZone": str(r[1]),
                "damageType": str(r[2]),
            }
            for r in self.conn.execute(
                """
                SELECT is_repaired, component_zone, damage_type
                FROM vehicle_damage_records
                WHERE vehicle_id = ?
                """,
                (vid,),
            ).fetchall()
        ]
        maints = [
            {"category": str(r[0])}
            for r in self.conn.execute(
                "SELECT category FROM maintenance_records WHERE vehicle_id = ?",
                (vid,),
            ).fetchall()
        ]
        docs = [
            {"documentCategory": str(r[0])}
            for r in self.conn.execute(
                "SELECT document_category FROM vehicle_documents "
                "WHERE vehicle_id = ? AND status = 'active'",
                (vid,),
            ).fetchall()
        ]
        insp_rows = self.conn.execute(
            """
            SELECT id FROM vehicle_inspections
            WHERE vehicle_id = ? AND status = 'active'
            """,
            (vid,),
        ).fetchall()
        inspections: list[dict[str, Any]] = []
        for ir in insp_rows:
            meas_count = self.conn.execute(
                "SELECT COUNT(*) FROM vehicle_inspection_measurements WHERE inspection_id = ?",
                (str(ir[0]),),
            ).fetchone()
            inspections.append({"measurements": [{}] if meas_count and meas_count[0] > 0 else []})

        price_history = [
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
                (vid,),
            ).fetchall()
        ]

        odometer_analysis = analyze_odometer_timeline(odo_records)
        autotrust = compute_autotrust_score(
            vehicle_summary=vehicle_summary,
            odometer_analysis=odometer_analysis,
            photos=photos,
            damages=damages,
            maints=maints,
            docs=docs,
            inspections=inspections,
        )
        price_analysis = analyze_price_history_and_market(
            self.conn, vid, price_history, vehicle_summary
        )

        return {
            "found": True,
            "vehicleId": vid,
            "configurationId": str(vrow[1]) if vrow and vrow[1] is not None else None,
            "modelYear": vehicle_summary["modelYear"],
            "saleCountryCode": vehicle_summary["saleCountryCode"],
            "makeName": make_name,
            "modelName": model_name,
            "vehicleLabel": label,
            "maskedIdentifier": masked,
            "reportId": str(rep_row[0]) if rep_row else None,
            "autoTrustScore": autotrust.get("score"),
            "autoTrustBand": autotrust.get("band")
            if autotrust.get("score") is not None
            else _score_band(None),
            "odometerHasDivergence": bool(odometer_analysis.get("hasDivergence")),
            "unrepairedDamagesCount": sum(1 for d in damages if not d["isRepaired"]),
            "marketComparison": price_analysis.get("marketComparison") or {},
        }

    def _compute_demand_15d(
        self,
        *,
        vehicle_id: str | None,
        make_name: str | None,
        model_name: str | None,
        label_fallback: str,
    ) -> int:
        cutoff = (datetime.now(UTC) - timedelta(days=15)).isoformat().replace("+00:00", "Z")
        total = 0

        if vehicle_id:
            row = self.conn.execute(
                """
                SELECT COUNT(*)
                FROM listing_events le
                JOIN listings l ON l.id = le.listing_id
                WHERE l.vehicle_id = ?
                  AND le.is_bot_filtered = 0
                  AND le.created_at >= ?
                """,
                (vehicle_id, cutoff),
            ).fetchone()
            total += int(row[0]) if row else 0
        else:
            row = self.conn.execute(
                """
                SELECT COUNT(*)
                FROM listing_events le
                WHERE le.is_bot_filtered = 0
                  AND le.created_at >= ?
                """,
                (cutoff,),
            ).fetchone()
            total += int(row[0]) if row else 0

        terms: list[str] = []
        if model_name and model_name.strip():
            terms.append(model_name.strip().lower())
        elif make_name and make_name.strip():
            terms.append(make_name.strip().lower())
        else:
            for tok in label_fallback.strip().lower().split():
                clean = tok.strip(",.;:/-()[]")
                if (
                    len(clean) >= 3
                    and not clean.isdigit()
                    and clean not in ("veiculo", "veículo")
                ):
                    terms.append(clean)
                if len(terms) >= 3:
                    break

        if terms:
            search_clauses = " OR ".join(
                "(LOWER(COALESCE(query_text, '')) LIKE ? OR LOWER(filters_json) LIKE ?)"
                for _ in terms
            )
            search_params: list[Any] = [cutoff]
            for t in terms:
                pat = f"%{t}%"
                search_params.extend([pat, pat])
            srow = self.conn.execute(
                f"""
                SELECT COUNT(*)
                FROM search_events
                WHERE created_at >= ?
                  AND ({search_clauses})
                """,
                tuple(search_params),
            ).fetchone()
            total += int(srow[0]) if srow else 0

            intent_clauses = " OR ".join(
                "(LOWER(raw_query) LIKE ? OR LOWER(extracted_intent_json) LIKE ?)"
                for _ in terms
            )
            intent_params: list[Any] = [cutoff]
            for t in terms:
                pat = f"%{t}%"
                intent_params.extend([pat, pat])
            irow = self.conn.execute(
                f"""
                SELECT COUNT(*)
                FROM buyer_intents
                WHERE created_at >= ?
                  AND ({intent_clauses})
                """,
                tuple(intent_params),
            ).fetchone()
            total += int(irow[0]) if irow else 0

        return total

    def _compute_store_comparables(
        self,
        *,
        vehicle_id: str | None,
        configuration_id: str | None,
        model_year: int | None,
        currency_code: str,
        country_code: str | None,
    ) -> int:
        params: list[Any] = [currency_code]
        clauses = [
            "l.status = 'published'",
            "lp.currency_code = ?",
            "(l.seller_profile_type IN ('dealer', 'independent_pro')"
            " OR l.organization_id IS NOT NULL)",
        ]
        if vehicle_id:
            clauses.append("l.vehicle_id != ?")
            params.append(vehicle_id)
        if country_code:
            clauses.append("l.country_code = ?")
            params.append(country_code)

        where_base = " AND ".join(clauses)
        if configuration_id:
            row = self.conn.execute(
                f"""
                SELECT COUNT(*)
                FROM listings l
                JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
                JOIN vehicles v ON v.id = l.vehicle_id
                WHERE {where_base} AND v.configuration_id = ?
                """,
                (*params, configuration_id),
            ).fetchone()
            count = int(row[0]) if row else 0
            if count > 0:
                return count

        if model_year is not None:
            row = self.conn.execute(
                f"""
                SELECT COUNT(*)
                FROM listings l
                JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
                JOIN vehicles v ON v.id = l.vehicle_id
                WHERE {where_base} AND v.model_year BETWEEN ? AND ?
                """,
                (*params, model_year - 1, model_year + 1),
            ).fetchone()
            return int(row[0]) if row else 0

        row = self.conn.execute(
            f"""
            SELECT COUNT(*)
            FROM listings l
            JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
            WHERE {where_base}
            """,
            tuple(params),
        ).fetchone()
        return int(row[0]) if row else 0

    def evaluate(
        self,
        user_id: str,
        payload: AutoTradeEvaluateRequest,
    ) -> AutoTradeEvaluationRead:
        if payload.organizationId and not self._is_admin(user_id):
            if not self._is_org_member(user_id, payload.organizationId):
                raise PermissionDeniedError("Usuário não pertence à organização informada.")

        access_mode = self._assert_autotrade_access(user_id, payload.organizationId)

        veh_ctx: dict[str, Any] | None = None
        if payload.identifierValue and payload.identifierValue.strip():
            veh_ctx = self._resolve_vehicle_context(
                payload.identifierValue, payload.identifierType
            )

        vehicle_id = str(veh_ctx["vehicleId"]) if veh_ctx and veh_ctx.get("vehicleId") else None
        report_id = str(veh_ctx["reportId"]) if veh_ctx and veh_ctx.get("reportId") else None
        masked_id = (
            str(veh_ctx["maskedIdentifier"])
            if veh_ctx and veh_ctx.get("maskedIdentifier")
            else None
        )
        vehicle_label = (
            (payload.vehicleLabel or "").strip()
            or (str(veh_ctx["vehicleLabel"]) if veh_ctx and veh_ctx.get("vehicleLabel") else "")
            or "Veículo em avaliação"
        )

        # Cálculos determinísticos exatos em centavos/unidades menores
        resale = int(payload.estimatedResaleMinor)
        acquisition = int(payload.acquisitionPriceMinor)
        prep = int(payload.preparationCostMinor)
        extra = int(payload.additionalExpensesMinor)

        gross_margin = resale - acquisition - prep
        net_margin = gross_margin - extra

        gross_margin_pct = round((gross_margin / resale) * 100.0, 2) if resale > 0 else None
        net_margin_pct = round((net_margin / resale) * 100.0, 2) if resale > 0 else None
        total_invested = acquisition + prep + extra
        roi_pct = round((net_margin / total_invested) * 100.0, 2) if total_invested > 0 else None

        demand_15d = self._compute_demand_15d(
            vehicle_id=vehicle_id,
            make_name=veh_ctx.get("makeName") if veh_ctx else None,
            model_name=veh_ctx.get("modelName") if veh_ctx else None,
            label_fallback=vehicle_label,
        )
        store_comparables = self._compute_store_comparables(
            vehicle_id=vehicle_id,
            configuration_id=veh_ctx.get("configurationId") if veh_ctx else None,
            model_year=veh_ctx.get("modelYear") if veh_ctx else None,
            currency_code=payload.currencyCode,
            country_code=veh_ctx.get("saleCountryCode") if veh_ctx else None,
        )

        market_comp = (veh_ctx.get("marketComparison") if veh_ctx else None) or {}
        market_avg = (
            int(market_comp["avgMinor"])
            if market_comp.get("avgMinor") is not None
            else None
        )
        market_median = (
            int(market_comp["medianMinor"])
            if market_comp.get("medianMinor") is not None
            else None
        )
        auto_trust_score = (
            int(veh_ctx["autoTrustScore"])
            if veh_ctx and veh_ctx.get("autoTrustScore") is not None
            else None
        )
        auto_trust_band = (
            str(veh_ctx["autoTrustBand"])
            if veh_ctx and veh_ctx.get("autoTrustBand")
            else _score_band(auto_trust_score)
        )

        risk_flags: list[str] = []
        recommendations: list[str] = []

        if net_margin < 0:
            risk_flags.append("Margem líquida operacional negativa após preparação e despesas.")
        elif net_margin_pct is not None and net_margin_pct < 6:
            risk_flags.append("Margem líquida estreita (abaixo de 6% da revenda estimada).")

        if veh_ctx and not veh_ctx.get("found"):
            risk_flags.append(
                "VIN/chassi ainda não consta no histórico interno AutoPassport."
            )
        if veh_ctx and veh_ctx.get("odometerHasDivergence"):
            risk_flags.append("Divergência de leitura de quilometragem detectada no histórico.")
        if veh_ctx and int(veh_ctx.get("unrepairedDamagesCount") or 0) > 0:
            n_dmg = int(veh_ctx["unrepairedDamagesCount"])
            risk_flags.append(f"{n_dmg} avaria(s) não reparada(s) registrada(s) no histórico.")
        if market_median is not None and resale > int(market_median * 1.1):
            risk_flags.append("Revenda estimada mais de 10% acima da mediana anunciada.")
        if prep > 0:
            recommendations.append(
                "Cotar serviços de preparação em oficinas parceiras antes do fechamento."
            )
        if demand_15d >= 5:
            recommendations.append(
                "Demanda recente aquecida nos últimos 15 dias para este perfil de veículo."
            )
        else:
            recommendations.append(
                "Considerar prazo de giro conservador devido à baixa demanda observada (15d)."
            )
        if vehicle_id:
            recommendations.append(
                "Revisar o AutoReport completo antes de confirmar o valor de aquisição."
            )
        else:
            recommendations.append(
                "Informe um VIN/chassi para cruzar AutoTrust Score e histórico do AutoPassport."
            )

        if net_margin < 0:
            verdict: AutoTradeVerdict = "reject"
        elif net_margin_pct is not None and net_margin_pct >= 12 and not (
            veh_ctx and veh_ctx.get("odometerHasDivergence")
        ):
            verdict = "strong_buy"
        elif net_margin_pct is not None and net_margin_pct >= 6:
            verdict = "viable"
        else:
            verdict = "caution"

        now_iso = _utc_now()
        eval_id: str | None = None
        saved = False
        visibility: AutoTradeVisibility = (
            payload.visibility if payload.organizationId else "private"
        )

        if payload.saveEvaluation:
            eval_id = str(uuid4())

            def _insert() -> None:
                self.conn.execute(
                    """
                    INSERT INTO acquisition_evaluations (
                        id, user_id, organization_id, vehicle_id, report_id,
                        masked_identifier, vehicle_label, purpose, currency_code,
                        estimated_resale_minor, acquisition_price_minor,
                        preparation_cost_minor, additional_expenses_minor,
                        gross_margin_minor, net_operational_margin_minor,
                        expected_days_to_sell, buyer_demand_15d_count,
                        store_comparable_count, auto_trust_score,
                        risk_flags_json, recommendations_json, notes,
                        visibility, created_at, updated_at
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                    )
                    """,
                    (
                        eval_id,
                        user_id,
                        payload.organizationId,
                        vehicle_id,
                        report_id,
                        masked_id,
                        vehicle_label,
                        payload.purpose,
                        payload.currencyCode,
                        resale,
                        acquisition,
                        prep,
                        extra,
                        gross_margin,
                        net_margin,
                        payload.expectedDaysToSell,
                        demand_15d,
                        store_comparables,
                        auto_trust_score,
                        json.dumps(risk_flags, ensure_ascii=False),
                        json.dumps(recommendations, ensure_ascii=False),
                        payload.notes.strip() if payload.notes else None,
                        visibility,
                        now_iso,
                        now_iso,
                    ),
                )
                self.conn.commit()

            run_with_lock_retry(_insert)
            saved = True

        return AutoTradeEvaluationRead(
            id=eval_id,
            saved=saved,
            accessMode=access_mode,
            vehicleId=vehicle_id,
            reportId=report_id,
            maskedIdentifier=masked_id,
            vehicleLabel=vehicle_label,
            purpose=payload.purpose,
            currencyCode=payload.currencyCode,
            estimatedResaleMinor=resale,
            acquisitionPriceMinor=acquisition,
            preparationCostMinor=prep,
            additionalExpensesMinor=extra,
            grossMarginMinor=gross_margin,
            netOperationalMarginMinor=net_margin,
            grossMarginPct=gross_margin_pct,
            netMarginPct=net_margin_pct,
            roiPct=roi_pct,
            expectedDaysToSell=payload.expectedDaysToSell,
            buyerDemand15dCount=demand_15d,
            storeComparableCount=store_comparables,
            marketAvgMinor=market_avg,
            marketMedianMinor=market_median,
            autoTrustScore=auto_trust_score,
            autoTrustBand=auto_trust_band,
            riskFlags=risk_flags,
            recommendations=recommendations,
            notes=payload.notes.strip() if payload.notes else None,
            visibility=visibility,
            organizationId=payload.organizationId,
            verdict=verdict,
            disclaimer=_DISCLAIMER,
            createdAt=now_iso,
        )

    def _row_to_read(self, r: Any, access_mode: AutoTradeAccessMode) -> AutoTradeEvaluationRead:
        resale = int(r[9])
        acquisition = int(r[10])
        prep = int(r[11])
        extra = int(r[12])
        gross = int(r[13])
        net = int(r[14])
        total_invested = acquisition + prep + extra
        gross_pct = round((gross / resale) * 100.0, 2) if resale > 0 else None
        net_pct = round((net / resale) * 100.0, 2) if resale > 0 else None
        roi_pct = round((net / total_invested) * 100.0, 2) if total_invested > 0 else None
        score = int(r[18]) if r[18] is not None else None
        try:
            risk_flags = json.loads(str(r[19] or "[]"))
        except Exception:
            risk_flags = []
        try:
            recommendations = json.loads(str(r[20] or "[]"))
        except Exception:
            recommendations = []

        if net < 0:
            verdict: AutoTradeVerdict = "reject"
        elif net_pct is not None and net_pct >= 12:
            verdict = "strong_buy"
        elif net_pct is not None and net_pct >= 6:
            verdict = "viable"
        else:
            verdict = "caution"

        purpose_raw = str(r[7])
        purpose: AutoTradePurpose = (
            purpose_raw
            if purpose_raw in ("resale", "personal_use", "trade_in", "consignment")
            else "resale"
        )  # type: ignore[assignment]
        currency_raw = str(r[8])
        currency: CurrencyCode = (
            currency_raw if currency_raw in ("BRL", "PYG", "USD") else "BRL"
        )  # type: ignore[assignment]
        vis_raw = str(r[22])
        visibility: AutoTradeVisibility = (
            vis_raw if vis_raw in ("private", "organization") else "private"
        )  # type: ignore[assignment]

        return AutoTradeEvaluationRead(
            id=str(r[0]),
            saved=True,
            accessMode=access_mode,
            organizationId=str(r[2]) if r[2] is not None else None,
            vehicleId=str(r[3]) if r[3] is not None else None,
            reportId=str(r[4]) if r[4] is not None else None,
            maskedIdentifier=str(r[5]) if r[5] is not None else None,
            vehicleLabel=str(r[6]),
            purpose=purpose,
            currencyCode=currency,
            estimatedResaleMinor=resale,
            acquisitionPriceMinor=acquisition,
            preparationCostMinor=prep,
            additionalExpensesMinor=extra,
            grossMarginMinor=gross,
            netOperationalMarginMinor=net,
            grossMarginPct=gross_pct,
            netMarginPct=net_pct,
            roiPct=roi_pct,
            expectedDaysToSell=int(r[15]) if r[15] is not None else None,
            buyerDemand15dCount=int(r[16] or 0),
            storeComparableCount=int(r[17] or 0),
            autoTrustScore=score,
            autoTrustBand=_score_band(score),
            riskFlags=[str(x) for x in risk_flags],
            recommendations=[str(x) for x in recommendations],
            notes=str(r[21]) if r[21] is not None else None,
            visibility=visibility,
            verdict=verdict,
            disclaimer=_DISCLAIMER,
            createdAt=str(r[23]),
        )

    def list_evaluations(
        self,
        user_id: str,
        organization_id: str | None = None,
        limit: int = 30,
    ) -> list[AutoTradeEvaluationRead]:
        access_mode = self._assert_autotrade_access(user_id, organization_id)
        safe_limit = max(1, min(100, int(limit)))

        cols = (
            "id, user_id, organization_id, vehicle_id, report_id, masked_identifier, "
            "vehicle_label, purpose, currency_code, estimated_resale_minor, "
            "acquisition_price_minor, preparation_cost_minor, additional_expenses_minor, "
            "gross_margin_minor, net_operational_margin_minor, expected_days_to_sell, "
            "buyer_demand_15d_count, store_comparable_count, auto_trust_score, "
            "risk_flags_json, recommendations_json, notes, visibility, created_at"
        )
        if organization_id and (
            self._is_admin(user_id) or self._is_org_member(user_id, organization_id)
        ):
            rows = self.conn.execute(
                f"""
                SELECT {cols}
                FROM acquisition_evaluations
                WHERE user_id = ?
                   OR (organization_id = ? AND visibility = 'organization')
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (user_id, organization_id, safe_limit),
            ).fetchall()
        else:
            rows = self.conn.execute(
                f"""
                SELECT {cols}
                FROM acquisition_evaluations
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (user_id, safe_limit),
            ).fetchall()

        return [self._row_to_read(r, access_mode) for r in rows]

    def delete_evaluation(
        self,
        user_id: str,
        evaluation_id: str,
    ) -> AutoTradeDeleteRead:
        row = self.conn.execute(
            """
            SELECT id, user_id, organization_id, visibility
            FROM acquisition_evaluations
            WHERE id = ?
            """,
            (evaluation_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Avaliação de aquisição não encontrada.")

        owner_id = str(row[1])
        org_id = str(row[2]) if row[2] is not None else None
        visibility = str(row[3])

        allowed = owner_id == user_id or self._is_admin(user_id)
        if not allowed and org_id and visibility == "organization":
            allowed = self._is_org_member(user_id, org_id)

        if not allowed:
            raise PermissionDeniedError(
                "Sem permissão para excluir esta avaliação de aquisição."
            )

        def _delete() -> None:
            self.conn.execute(
                "DELETE FROM acquisition_evaluations WHERE id = ?",
                (evaluation_id,),
            )
            self.conn.commit()

        run_with_lock_retry(_delete)
        return AutoTradeDeleteRead(deleted=True, id=evaluation_id)
