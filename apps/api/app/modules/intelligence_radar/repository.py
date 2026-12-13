"""Repositório SQL Marco 4 — IPD, Rede B2B, Radar Diário IA, Reputação e Agentes."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone
from typing import Any
from uuid import uuid4
from zoneinfo import ZoneInfo

from app.core.database import run_with_lock_retry
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.intelligence_radar.constants import (
    AI_AGENTS_FEATURE_KEY,
    DEFAULT_AI_AGENTS,
    JOB_TYPE_DAILY_RADAR,
    sanitize_untrusted_text,
)
from app.modules.intelligence_radar.schemas import (
    AcquisitionEvaluateRequest,
    AcquisitionEvaluateResponse,
    AiAgentCatalogResponse,
    AiAgentRead,
    AiAgentRunRequest,
    AiAgentRunResponse,
    AiExecutionLogRead,
    AiRecommendationRead,
    B2bOfferCreateRequest,
    B2bOfferRead,
    B2bVisibility,
    CurrencyCode,
    IntelligenceTier,
    IpdStatus,
    JobRunRead,
    MarketBreakdownItem,
    MarketIntelligenceResponse,
    OpportunityPreferencesRead,
    OpportunityPreferencesUpsertRequest,
    OpportunityResultRead,
    OpportunityResultStatus,
    RadarEntitlementRead,
    RadarOverviewResponse,
    RadarRunResponse,
    ReputationSummaryResponse,
    ReviewModerationStatus,
    ScheduledJobRead,
    SellerReviewCreateRequest,
    SellerReviewModerateRequest,
    SellerReviewRead,
    SubjectType,
    TrustScoreRead,
)


class DomainApiError(Exception):
    """Erro de regra de negócio com código HTTP e identificador máquina explícito."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _local_date_for_tz(timezone_name: str, now_utc: datetime | None = None) -> str:
    base = now_utc or datetime.now(UTC)
    try:
        tz: Any = ZoneInfo(timezone_name)
    except Exception:
        fixed_offsets = {
            "America/Sao_Paulo": timezone(timedelta(hours=-3)),
            "America/Asuncion": timezone(timedelta(hours=-4)),
        }
        tz = fixed_offsets.get(timezone_name, UTC)
    return base.astimezone(tz).strftime("%Y-%m-%d")


def _parse_json_list(raw: str | None, fallback: list[str] | None = None) -> list[str]:
    if not raw:
        return list(fallback or [])
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x) for x in parsed]
    except Exception:
        pass
    return list(fallback or [])


def _vehicle_label_sql(alias: str = "v") -> str:
    return (
        f"TRIM(COALESCE(mk.name || ' ', '') || COALESCE(vm.name || ' ', '') "
        f"|| COALESCE(CAST({alias}.model_year AS TEXT), ''))"
    )


def _vehicle_joins_sql(alias: str = "v") -> str:
    return (
        f"LEFT JOIN vehicle_configurations vc ON vc.id = {alias}.configuration_id "
        "LEFT JOIN trims t ON t.id = vc.trim_id "
        "LEFT JOIN model_years my ON my.id = t.model_year_id "
        "LEFT JOIN generations g ON g.id = my.generation_id "
        "LEFT JOIN vehicle_models vm ON vm.id = g.model_id "
        "LEFT JOIN makes mk ON mk.id = vm.make_id "
    )


@dataclass
class VerifiedProContext:
    user_id: str
    organization_id: str | None


class IntelligenceRadarRepository:
    """Persistência e regras determinísticas do Marco 4."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _is_platform_admin(self, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND profile_type = 'admin' AND status = 'active'
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return row is not None

    def _resolve_user_org_id(self, user_id: str) -> str | None:
        row = self.conn.execute(
            """
            SELECT organization_id FROM memberships
            WHERE user_id = ? AND status = 'active'
            ORDER BY created_at ASC
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        if row and row[0]:
            return str(row[0])
        org = self.conn.execute(
            """
            SELECT id FROM organizations
            WHERE created_by_user_id = ?
            ORDER BY created_at ASC
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return str(org[0]) if org and org[0] else None

    def _resolve_intelligence_tier(self, user_id: str | None) -> IntelligenceTier:
        if user_id is None:
            return "GUEST"
        now_iso = _utc_now()
        sub = self.conn.execute(
            """
            SELECT plan_code FROM subscriptions
            WHERE user_id = ? AND status = 'active' AND expires_at > ?
            ORDER BY expires_at DESC
            LIMIT 1
            """,
            (user_id, now_iso),
        ).fetchone()
        if sub and str(sub[0]) in {
            "individual_premium",
            "prof_basic",
            "prof_plus",
            "prof_full_premium",
            "enterprise",
        }:
            return "PROFESSIONAL"

        prof = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND status = 'active'
              AND profile_type IN ('dealer', 'independent_pro', 'workshop', 'admin')
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        if prof is not None:
            return "PROFESSIONAL"
        return "INDIVIDUAL"

    # ------------------------------------------------------------------
    # 1. Inteligência de Mercado & IPD
    # ------------------------------------------------------------------

    def get_market_intelligence(
        self,
        *,
        user_id: str | None,
        country_code: str | None = None,
        make: str | None = None,
        model: str | None = None,
        currency_code: CurrencyCode = "BRL",
    ) -> MarketIntelligenceResponse:
        tier = self._resolve_intelligence_tier(user_id)
        where_parts = ["l.status = 'published'"]
        params: list[Any] = []
        if country_code:
            where_parts.append("UPPER(l.country_code) = UPPER(?)")
            params.append(country_code.strip())
        if make:
            where_parts.append("(LOWER(COALESCE(mk.name, '')) = LOWER(?) OR LOWER(l.title) LIKE ?)")
            params.append(make.strip())
            params.append(f"%{make.strip().lower()}%")
        if model:
            where_parts.append("(LOWER(COALESCE(vm.name, '')) = LOWER(?) OR LOWER(l.title) LIKE ?)")
            params.append(model.strip())
            params.append(f"%{model.strip().lower()}%")

        where_sql = " AND ".join(where_parts)
        joins_sql = (
            "FROM listings l LEFT JOIN vehicles v ON v.id = l.vehicle_id " + _vehicle_joins_sql("v")
        )

        supply_row = self.conn.execute(
            f"SELECT COUNT(DISTINCT l.id) {joins_sql} WHERE {where_sql}",
            tuple(params),
        ).fetchone()
        active_supply = int(supply_row[0]) if supply_row else 0

        demand_params = list(params)
        demand_row = self.conn.execute(
            f"""
            SELECT COUNT(DISTINCT actor_key) FROM (
                SELECT COALESCE(le.actor_user_id, le.visitor_fingerprint_hash) AS actor_key
                {joins_sql}
                JOIN listing_events le ON le.listing_id = l.id
                WHERE {where_sql}
                  AND COALESCE(le.actor_user_id, le.visitor_fingerprint_hash) IS NOT NULL
                UNION
                SELECT f.user_id AS actor_key
                {joins_sql}
                JOIN favorites f ON f.listing_id = l.id
                WHERE {where_sql}
            )
            """,
            tuple(demand_params + list(params)),
        ).fetchone()
        unique_demand = int(demand_row[0]) if demand_row else 0

        search_filters: list[str] = ["1=1"]
        search_params: list[Any] = []
        if make:
            search_filters.append("LOWER(ss.query_text || ' ' || ss.filters_json) LIKE ?")
            search_params.append(f"%{make.strip().lower()}%")
        if model:
            search_filters.append("LOWER(ss.query_text || ' ' || ss.filters_json) LIKE ?")
            search_params.append(f"%{model.strip().lower()}%")
        saved_sql = (
            "SELECT COUNT(DISTINCT ss.user_id) FROM saved_searches ss "
            f"WHERE {' AND '.join(search_filters)}"
        )
        saved_row = self.conn.execute(saved_sql, tuple(search_params)).fetchone()
        if saved_row:
            unique_demand += int(saved_row[0])

        if active_supply == 0:
            ipd_value: float | None = None
            ipd_status: IpdStatus = "no_supply"
        else:
            ipd_value = round(unique_demand / active_supply, 2)
            if ipd_value >= 2.0:
                ipd_status = "high_demand"
            elif ipd_value >= 0.8:
                ipd_status = "balanced"
            else:
                ipd_status = "high_supply"

        price_row = self.conn.execute(
            f"""
            SELECT
                COUNT(lp.id),
                AVG(lp.amount_minor),
                MIN(lp.amount_minor),
                MAX(lp.amount_minor)
            {joins_sql}
            JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
            WHERE {where_sql} AND lp.currency_code = ?
            """,
            tuple(params + [currency_code]),
        ).fetchone()

        sample_count = int(price_row[0]) if price_row and price_row[0] is not None else 0
        insufficient_data = sample_count == 0
        avg_price = (
            int(round(float(price_row[1])))
            if (not insufficient_data and price_row and price_row[1] is not None)
            else None
        )
        min_price = (
            int(price_row[2])
            if (not insufficient_data and price_row and price_row[2] is not None)
            else None
        )
        max_price = (
            int(price_row[3])
            if (not insufficient_data and price_row and price_row[3] is not None)
            else None
        )

        breakdown: list[MarketBreakdownItem] = []
        if tier == "PROFESSIONAL" and not insufficient_data:
            b_rows = self.conn.execute(
                f"""
                SELECT
                    UPPER(l.country_code),
                    COALESCE(mk.name, 'Geral'),
                    COUNT(DISTINCT l.id),
                    AVG(lp.amount_minor),
                    lp.currency_code
                {joins_sql}
                JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
                WHERE {where_sql} AND lp.currency_code = ?
                GROUP BY UPPER(l.country_code), COALESCE(mk.name, 'Geral'), lp.currency_code
                ORDER BY COUNT(DISTINCT l.id) DESC
                LIMIT 12
                """,
                tuple(params + [currency_code]),
            ).fetchall()
            for r in b_rows:
                breakdown.append(
                    MarketBreakdownItem(
                        countryCode=str(r[0]),
                        make=str(r[1]),
                        supplyCount=int(r[2]),
                        avgPriceMinor=int(round(float(r[3]))) if r[3] is not None else None,
                        currencyCode=str(r[4]),
                    )
                )

        if tier == "GUEST":
            return MarketIntelligenceResponse(
                tier="GUEST",
                countryCode=country_code,
                make=make,
                model=model,
                currencyCode=currency_code,
                activeSupplyCount=active_supply,
                uniqueInterestedUsers=None,
                ipdValue=None,
                ipdStatus=ipd_status,
                sampleCount=sample_count,
                insufficientData=insufficient_data,
                avgPriceMinor=avg_price,
                minPriceMinor=None,
                maxPriceMinor=None,
                tierNotice=(
                    "Modo visitante: faça login para visualizar IPD numérico e faixas detalhadas."
                ),
                breakdown=[],
            )
        if tier == "INDIVIDUAL":
            return MarketIntelligenceResponse(
                tier="INDIVIDUAL",
                countryCode=country_code,
                make=make,
                model=model,
                currencyCode=currency_code,
                activeSupplyCount=active_supply,
                uniqueInterestedUsers=unique_demand,
                ipdValue=ipd_value,
                ipdStatus=ipd_status,
                sampleCount=sample_count,
                insufficientData=insufficient_data,
                avgPriceMinor=avg_price,
                minPriceMinor=min_price,
                maxPriceMinor=max_price,
                tierNotice=(
                    "Plano Particular: IPD básico liberado. Breakdown regional exclusivo PRO."
                ),
                breakdown=[],
            )
        return MarketIntelligenceResponse(
            tier="PROFESSIONAL",
            countryCode=country_code,
            make=make,
            model=model,
            currencyCode=currency_code,
            activeSupplyCount=active_supply,
            uniqueInterestedUsers=unique_demand,
            ipdValue=ipd_value,
            ipdStatus=ipd_status,
            sampleCount=sample_count,
            insufficientData=insufficient_data,
            avgPriceMinor=avg_price,
            minPriceMinor=min_price,
            maxPriceMinor=max_price,
            tierNotice="Modo Profissional: acesso integral ao IPD e breakdown por país/marca.",
            breakdown=breakdown,
        )

    def evaluate_acquisition(
        self, payload: AcquisitionEvaluateRequest
    ) -> AcquisitionEvaluateResponse:
        holding_total = payload.expected_days_in_stock * payload.holding_daily_cost_minor
        total_cost = (
            payload.asking_price_minor
            + payload.reconditioning_cost_minor
            + payload.logistics_cost_minor
            + payload.taxes_and_fees_minor
            + holding_total
        )
        net_profit = payload.estimated_market_resale_minor - total_cost
        margin_pct = round((net_profit / payload.estimated_market_resale_minor) * 100.0, 2)
        roi_pct = round((net_profit / total_cost) * 100.0, 2) if total_cost > 0 else 0.0
        if margin_pct >= 12.0:
            verdict = "recommended"
        elif margin_pct >= 5.0:
            verdict = "caution"
        else:
            verdict = "reject"
        return AcquisitionEvaluateResponse(
            vehicleTitle=payload.vehicle_title.strip(),
            currencyCode=payload.currency_code,
            askingPriceMinor=payload.asking_price_minor,
            holdingCostTotalMinor=holding_total,
            totalAcquisitionCostMinor=total_cost,
            estimatedMarketResaleMinor=payload.estimated_market_resale_minor,
            estimatedNetProfitMinor=net_profit,
            estimatedMarginPct=margin_pct,
            roiPct=roi_pct,
            verdict=verdict,
            requiresHumanApproval=True,
        )

    # ------------------------------------------------------------------
    # 2. Rede B2B de Estoque & Proteção de Preço
    # ------------------------------------------------------------------

    def _assert_verified_b2b_pro(self, user_id: str) -> VerifiedProContext:
        prof_row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND status = 'active'
              AND profile_type IN ('dealer', 'independent_pro')
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        badge_row = self.conn.execute(
            """
            SELECT 1 FROM verification_badges
            WHERE subject_type = 'user' AND subject_id = ?
              AND badge_code = 'identity_verified'
              AND status = 'active' AND revoked_at IS NULL
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        if prof_row is None or badge_row is None:
            raise DomainApiError(
                403,
                "b2b_verified_pro_required",
                "A rede B2B exige perfil profissional (dealer ou independent_pro) "
                "com selo identity_verified.",
            )
        return VerifiedProContext(
            user_id=user_id,
            organization_id=self._resolve_user_org_id(user_id),
        )

    def _row_to_b2b_offer(self, row: tuple[Any, ...]) -> B2bOfferRead:
        vis = str(row[7])
        visibility: B2bVisibility = "internal" if vis == "internal" else "network_verified"
        cc = str(row[9])
        currency: CurrencyCode = cc if cc in ("BRL", "PYG", "USD") else "BRL"
        label = str(row[13]).strip() or f"Veículo #{str(row[5])[:8]}"
        return B2bOfferRead(
            id=str(row[0]),
            organizationId=str(row[1]) if row[1] is not None else None,
            organizationName=str(row[14]) if row[14] is not None else None,
            branchId=str(row[2]) if row[2] is not None else None,
            ownerUserId=str(row[3]),
            vehicleId=str(row[4]),
            vehicleLabel=label,
            listingId=str(row[6]) if row[6] is not None else None,
            visibility=visibility,
            b2bPriceMinor=int(row[8]),
            currencyCode=currency,
            conditionNotes=str(row[10]) if row[10] is not None else None,
            status=str(row[11]),
            createdAt=str(row[12]),
            updatedAt=str(row[15]),
        )

    def list_b2b_offers(self, *, user_id: str) -> list[B2bOfferRead]:
        ctx = self._assert_verified_b2b_pro(user_id)
        rows = self.conn.execute(
            f"""
            SELECT
                bo.id, bo.organization_id, bo.branch_id, bo.owner_user_id,
                bo.vehicle_id, bo.vehicle_id, bo.listing_id, bo.visibility,
                bo.b2b_price_minor, bo.currency_code, bo.condition_notes,
                bo.status, bo.created_at,
                {_vehicle_label_sql("v")} AS vehicle_label,
                o.name AS org_name,
                bo.updated_at
            FROM b2b_offers bo
            JOIN vehicles v ON v.id = bo.vehicle_id
            {_vehicle_joins_sql("v")}
            LEFT JOIN organizations o ON o.id = bo.organization_id
            WHERE (
                (bo.visibility = 'network_verified' AND bo.status = 'active')
                OR (
                    bo.visibility = 'internal'
                    AND bo.organization_id IS NOT NULL
                    AND bo.organization_id = ?
                )
            )
            ORDER BY bo.created_at DESC
            """,
            (ctx.organization_id or "__none__",),
        ).fetchall()
        return [self._row_to_b2b_offer(r) for r in rows]

    def create_b2b_offer(self, *, user_id: str, payload: B2bOfferCreateRequest) -> B2bOfferRead:
        ctx = self._assert_verified_b2b_pro(user_id)
        veh = self.conn.execute(
            "SELECT owner_user_id, organization_id FROM vehicles WHERE id = ?",
            (payload.vehicle_id,),
        ).fetchone()
        if veh is None:
            raise ResourceNotFoundError("Veículo não encontrado.")
        veh_owner = str(veh[0])
        veh_org = str(veh[1]) if veh[1] is not None else None
        if veh_owner != ctx.user_id and (not ctx.organization_id or veh_org != ctx.organization_id):
            raise PermissionDeniedError("Sem permissão para ofertar veículo de terceiros no B2B.")

        target_org = veh_org or ctx.organization_id
        if payload.visibility == "internal" and not target_org:
            raise BusinessRuleError(
                "Ofertas com visibilidade 'internal' exigem vínculo com uma organização ativa."
            )

        now_iso = _utc_now()
        offer_id = f"b2b_{uuid4().hex}"
        clean_notes = (
            sanitize_untrusted_text(payload.condition_notes, max_len=500)
            if payload.condition_notes
            else None
        )

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO b2b_offers (
                    id, organization_id, branch_id, owner_user_id, vehicle_id,
                    listing_id, visibility, b2b_price_minor, currency_code,
                    condition_notes, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
                """,
                (
                    offer_id,
                    target_org,
                    payload.branch_id,
                    ctx.user_id,
                    payload.vehicle_id,
                    payload.listing_id,
                    payload.visibility,
                    payload.b2b_price_minor,
                    payload.currency_code,
                    clean_notes,
                    now_iso,
                    now_iso,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        row = self.conn.execute(
            f"""
            SELECT
                bo.id, bo.organization_id, bo.branch_id, bo.owner_user_id,
                bo.vehicle_id, bo.vehicle_id, bo.listing_id, bo.visibility,
                bo.b2b_price_minor, bo.currency_code, bo.condition_notes,
                bo.status, bo.created_at,
                {_vehicle_label_sql("v")} AS vehicle_label,
                o.name AS org_name,
                bo.updated_at
            FROM b2b_offers bo
            JOIN vehicles v ON v.id = bo.vehicle_id
            {_vehicle_joins_sql("v")}
            LEFT JOIN organizations o ON o.id = bo.organization_id
            WHERE bo.id = ?
            """,
            (offer_id,),
        ).fetchone()
        return self._row_to_b2b_offer(row)

    # ------------------------------------------------------------------
    # 3. Radar Diário IA Premium (DAILY_AI_OPPORTUNITY_SCAN)
    # ------------------------------------------------------------------

    def check_radar_entitlement(self, user_id: str) -> RadarEntitlementRead:
        """Valida entitlement por feature ativa ou concessão explícita (nunca por nome)."""
        now_iso = _utc_now()
        org_id = self._resolve_user_org_id(user_id)

        grant_row = self.conn.execute(
            """
            SELECT status, expires_at FROM entitlements
            WHERE (
                (subject_type = 'user' AND subject_id = ?)
                OR (subject_type = 'organization' AND subject_id = ?)
            )
              AND module_key = 'daily_ai_opportunity_scan'
            ORDER BY updated_at DESC
            LIMIT 1
            """,
            (user_id, org_id or "__none__"),
        ).fetchone()
        if grant_row and str(grant_row[0]) == "active":
            exp = str(grant_row[1]) if grant_row[1] is not None else None
            if exp is None or exp > now_iso:
                return RadarEntitlementRead(
                    hasEntitlement=True,
                    reasonCode="explicit_entitlement_active",
                    subscriptionStatus="active",
                    planCode="explicit_grant",
                    expiresAt=exp,
                )

        sub_row = self.conn.execute(
            """
            SELECT s.id, s.plan_code, s.status, s.expires_at, pf.access_mode
            FROM subscriptions s
            LEFT JOIN plan_features pf
              ON pf.plan_code = s.plan_code
             AND pf.feature_key = 'daily_ai_opportunity_scan'
            WHERE (s.user_id = ? OR (s.organization_id IS NOT NULL AND s.organization_id = ?))
            ORDER BY
                CASE WHEN s.status = 'active' THEN 0 ELSE 1 END,
                s.expires_at DESC
            LIMIT 1
            """,
            (user_id, org_id or "__none__"),
        ).fetchone()

        if sub_row is None:
            return RadarEntitlementRead(
                hasEntitlement=False,
                reasonCode="radar_entitlement_required",
                subscriptionStatus=None,
                planCode=None,
                expiresAt=None,
            )

        plan_code = str(sub_row[1])
        sub_status = str(sub_row[2])
        expires_at = str(sub_row[3])
        access_mode = str(sub_row[4]) if sub_row[4] is not None else "excluded"

        if sub_status == "paused":
            return RadarEntitlementRead(
                hasEntitlement=False,
                reasonCode="radar_subscription_paused",
                subscriptionStatus=sub_status,
                planCode=plan_code,
                expiresAt=expires_at,
            )
        if sub_status != "active" or expires_at <= now_iso:
            return RadarEntitlementRead(
                hasEntitlement=False,
                reasonCode="radar_subscription_expired",
                subscriptionStatus=sub_status,
                planCode=plan_code,
                expiresAt=expires_at,
            )
        if access_mode not in {"included", "premium", "unlimited", "quota"}:
            return RadarEntitlementRead(
                hasEntitlement=False,
                reasonCode="radar_feature_excluded_in_plan",
                subscriptionStatus=sub_status,
                planCode=plan_code,
                expiresAt=expires_at,
            )
        return RadarEntitlementRead(
            hasEntitlement=True,
            reasonCode="active_plan_feature",
            subscriptionStatus=sub_status,
            planCode=plan_code,
            expiresAt=expires_at,
        )

    def _assert_radar_entitlement(self, user_id: str) -> RadarEntitlementRead:
        ent = self.check_radar_entitlement(user_id)
        if not ent.has_entitlement:
            raise DomainApiError(
                403,
                ent.reason_code,
                "Seu plano atual ou assinatura não possui direito ativo ao Radar Diário IA.",
            )
        return ent

    def _row_to_preferences(self, row: tuple[Any, ...]) -> OpportunityPreferencesRead:
        cc = str(row[6])
        currency: CurrencyCode = cc if cc in ("BRL", "PYG", "USD") else "BRL"
        return OpportunityPreferencesRead(
            id=str(row[0]),
            userId=str(row[1]),
            organizationId=str(row[2]) if row[2] is not None else None,
            isEnabled=bool(row[3]),
            targetCountries=_parse_json_list(str(row[4]), ["BR", "PY"]),
            targetMakes=_parse_json_list(str(row[5])),
            targetModels=_parse_json_list(str(row[13])),
            maxPriceMinor=int(row[7]) if row[7] is not None else None,
            currencyCode=currency,
            minEstimatedMarginPct=float(row[8]),
            preferredFuelTypes=_parse_json_list(str(row[9])),
            preferredTransmissions=_parse_json_list(str(row[10])),
            minYear=int(row[11]) if row[11] is not None else None,
            maxYear=int(row[12]) if row[12] is not None else None,
            timezone=str(row[14]),
            updatedAt=str(row[15]),
        )

    def _row_to_scheduled_job(self, row: tuple[Any, ...]) -> ScheduledJobRead:
        return ScheduledJobRead(
            id=str(row[0]),
            jobType=str(row[1]),
            beneficiaryUserId=str(row[2]),
            status=str(row[3]),
            cronExpression=str(row[4]),
            timezone=str(row[5]),
            nextRunAt=str(row[6]) if row[6] is not None else None,
            lastRunAt=str(row[7]) if row[7] is not None else None,
            lastSuccessAt=str(row[8]) if row[8] is not None else None,
            pauseReason=str(row[9]) if row[9] is not None else None,
        )

    def _row_to_job_run(self, row: tuple[Any, ...]) -> JobRunRead:
        return JobRunRead(
            id=str(row[0]),
            scheduledJobId=str(row[1]) if row[1] is not None else None,
            jobType=str(row[2]),
            beneficiaryUserId=str(row[3]),
            localDateKey=str(row[4]),
            status=str(row[5]),
            attempts=int(row[6]),
            maxAttempts=int(row[7]),
            errorMessage=str(row[8]) if row[8] is not None else None,
            startedAt=str(row[9]) if row[9] is not None else None,
            finishedAt=str(row[10]) if row[10] is not None else None,
        )

    def _row_to_opportunity_result(self, row: tuple[Any, ...]) -> OpportunityResultRead:
        cc = str(row[12])
        currency: CurrencyCode = cc if cc in ("BRL", "PYG", "USD") else "BRL"
        st = str(row[15])
        res_status: OpportunityResultStatus = (
            st if st in ("new", "reviewed", "dismissed", "archived") else "new"
        )
        return OpportunityResultRead(
            id=str(row[0]),
            jobRunId=str(row[1]) if row[1] is not None else None,
            beneficiaryUserId=str(row[2]),
            localDateKey=str(row[3]),
            vehicleId=str(row[4]) if row[4] is not None else None,
            listingId=str(row[5]) if row[5] is not None else None,
            b2bOfferId=str(row[6]) if row[6] is not None else None,
            title=str(row[7]),
            sanitizedSummary=str(row[8]),
            marketAvgPriceMinor=int(row[9]) if row[9] is not None else None,
            offerPriceMinor=int(row[10]),
            estimatedProfitMinor=int(row[11]),
            estimatedMarginPct=float(row[13]),
            currencyCode=currency,
            ipdScore=float(row[14]) if row[14] is not None else None,
            confidenceScore=float(row[16]),
            status=res_status,
            requiresHumanApproval=bool(row[17]),
            createdAt=str(row[18]),
            updatedAt=str(row[19]),
        )

    def get_radar_overview(self, *, user_id: str) -> RadarOverviewResponse:
        ent = self.check_radar_entitlement(user_id)
        pref_row = self.conn.execute(
            """
            SELECT
                id, user_id, organization_id, is_enabled, target_countries_json,
                target_makes_json, currency_code, max_price_minor,
                min_estimated_margin_pct, preferred_fuel_types_json,
                preferred_transmissions_json, min_year, max_year,
                target_models_json, timezone, updated_at
            FROM opportunity_preferences
            WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
        job_row = self.conn.execute(
            """
            SELECT
                id, job_type, beneficiary_user_id, status, cron_expression,
                timezone, next_run_at, last_run_at, last_success_at, pause_reason
            FROM scheduled_jobs
            WHERE job_type = ? AND beneficiary_user_id = ?
            """,
            (JOB_TYPE_DAILY_RADAR, user_id),
        ).fetchone()
        run_rows = self.conn.execute(
            """
            SELECT
                id, scheduled_job_id, job_type, beneficiary_user_id, local_date_key,
                status, attempts, max_attempts, error_message, started_at, finished_at
            FROM job_runs
            WHERE job_type = ? AND beneficiary_user_id = ?
            ORDER BY created_at DESC
            LIMIT 10
            """,
            (JOB_TYPE_DAILY_RADAR, user_id),
        ).fetchall()
        result_rows = self.conn.execute(
            """
            SELECT
                id, job_run_id, beneficiary_user_id, local_date_key, vehicle_id,
                listing_id, b2b_offer_id, title, sanitized_summary,
                market_avg_price_minor, offer_price_minor, estimated_profit_minor,
                currency_code, estimated_margin_pct, ipd_score, status,
                confidence_score, requires_human_approval, created_at, updated_at
            FROM opportunity_results
            WHERE beneficiary_user_id = ?
            ORDER BY local_date_key DESC, estimated_margin_pct DESC
            LIMIT 30
            """,
            (user_id,),
        ).fetchall()

        return RadarOverviewResponse(
            entitlement=ent,
            preferences=self._row_to_preferences(pref_row) if pref_row else None,
            scheduledJob=self._row_to_scheduled_job(job_row) if job_row else None,
            recentRuns=[self._row_to_job_run(r) for r in run_rows],
            results=[self._row_to_opportunity_result(r) for r in result_rows],
        )

    def upsert_radar_preferences(
        self, *, user_id: str, payload: OpportunityPreferencesUpsertRequest
    ) -> OpportunityPreferencesRead:
        self._assert_radar_entitlement(user_id)
        org_id = self._resolve_user_org_id(user_id)
        now_iso = _utc_now()
        clean_makes = [
            sanitize_untrusted_text(m, max_len=60) for m in payload.target_makes if m.strip()
        ]
        clean_models = [
            sanitize_untrusted_text(m, max_len=60) for m in payload.target_models if m.strip()
        ]
        countries = [c.strip().upper() for c in payload.target_countries if c.strip()] or [
            "BR",
            "PY",
        ]

        existing = self.conn.execute(
            "SELECT id FROM opportunity_preferences WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        pref_id = str(existing[0]) if existing else f"opref_{uuid4().hex}"
        next_run = (
            (datetime.now(UTC) + timedelta(days=1))
            .replace(hour=10, minute=0, second=0, microsecond=0)
            .isoformat()
            .replace("+00:00", "Z")
        )

        def _save() -> None:
            if existing:
                self.conn.execute(
                    """
                    UPDATE opportunity_preferences
                    SET organization_id = ?, is_enabled = ?, target_countries_json = ?,
                        target_makes_json = ?, target_models_json = ?, max_price_minor = ?,
                        currency_code = ?, min_estimated_margin_pct = ?,
                        preferred_fuel_types_json = ?, preferred_transmissions_json = ?,
                        min_year = ?, max_year = ?, timezone = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        org_id,
                        int(payload.is_enabled),
                        json.dumps(countries),
                        json.dumps(clean_makes),
                        json.dumps(clean_models),
                        payload.max_price_minor,
                        payload.currency_code,
                        payload.min_estimated_margin_pct,
                        json.dumps(payload.preferred_fuel_types),
                        json.dumps(payload.preferred_transmissions),
                        payload.min_year,
                        payload.max_year,
                        payload.timezone,
                        now_iso,
                        pref_id,
                    ),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO opportunity_preferences (
                        id, user_id, organization_id, is_enabled, target_countries_json,
                        target_makes_json, target_models_json, max_price_minor, currency_code,
                        min_estimated_margin_pct, preferred_fuel_types_json,
                        preferred_transmissions_json, min_year, max_year, timezone,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        pref_id,
                        user_id,
                        org_id,
                        int(payload.is_enabled),
                        json.dumps(countries),
                        json.dumps(clean_makes),
                        json.dumps(clean_models),
                        payload.max_price_minor,
                        payload.currency_code,
                        payload.min_estimated_margin_pct,
                        json.dumps(payload.preferred_fuel_types),
                        json.dumps(payload.preferred_transmissions),
                        payload.min_year,
                        payload.max_year,
                        payload.timezone,
                        now_iso,
                        now_iso,
                    ),
                )

            job_status = "active" if payload.is_enabled else "paused"
            pause_reason = None if payload.is_enabled else "paused_by_user"
            existing_job = self.conn.execute(
                "SELECT id FROM scheduled_jobs WHERE job_type = ? AND beneficiary_user_id = ?",
                (JOB_TYPE_DAILY_RADAR, user_id),
            ).fetchone()
            if existing_job:
                self.conn.execute(
                    """
                    UPDATE scheduled_jobs
                    SET organization_id = ?, status = ?, timezone = ?,
                        pause_reason = ?, next_run_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        org_id,
                        job_status,
                        payload.timezone,
                        pause_reason,
                        next_run,
                        now_iso,
                        str(existing_job[0]),
                    ),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO scheduled_jobs (
                        id, job_type, beneficiary_user_id, organization_id,
                        status, cron_expression, timezone, next_run_at,
                        pause_reason, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, '0 7 * * *', ?, ?, ?, ?, ?)
                    """,
                    (
                        f"sjob_{uuid4().hex}",
                        JOB_TYPE_DAILY_RADAR,
                        user_id,
                        org_id,
                        job_status,
                        payload.timezone,
                        next_run,
                        pause_reason,
                        now_iso,
                        now_iso,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_save)
        row = self.conn.execute(
            """
            SELECT
                id, user_id, organization_id, is_enabled, target_countries_json,
                target_makes_json, currency_code, max_price_minor,
                min_estimated_margin_pct, preferred_fuel_types_json,
                preferred_transmissions_json, min_year, max_year,
                target_models_json, timezone, updated_at
            FROM opportunity_preferences
            WHERE id = ?
            """,
            (pref_id,),
        ).fetchone()
        return self._row_to_preferences(row)

    def run_radar_for_user(
        self,
        *,
        user_id: str,
        local_date_key: str | None = None,
        simulated_transient_failures: int = 0,
    ) -> RadarRunResponse:
        ent = self._assert_radar_entitlement(user_id)
        pref_row = self.conn.execute(
            """
            SELECT
                id, user_id, organization_id, is_enabled, target_countries_json,
                target_makes_json, currency_code, max_price_minor,
                min_estimated_margin_pct, preferred_fuel_types_json,
                preferred_transmissions_json, min_year, max_year,
                target_models_json, timezone, updated_at
            FROM opportunity_preferences
            WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
        prefs = self._row_to_preferences(pref_row) if pref_row else None
        if prefs and not prefs.is_enabled:
            raise DomainApiError(
                409,
                "radar_paused_by_user",
                "O Radar Diário IA está pausado nas suas preferências.",
            )

        timezone_name = prefs.timezone if prefs else "America/Sao_Paulo"
        date_key = local_date_key or _local_date_for_tz(timezone_name)
        org_id = self._resolve_user_org_id(user_id)

        job_row = self.conn.execute(
            "SELECT id, status FROM scheduled_jobs WHERE job_type = ? AND beneficiary_user_id = ?",
            (JOB_TYPE_DAILY_RADAR, user_id),
        ).fetchone()
        scheduled_job_id = str(job_row[0]) if job_row else None
        if job_row and str(job_row[1]) == "paused":
            raise DomainApiError(
                409,
                "radar_paused_by_user",
                "Agendamento do Radar Diário está pausado.",
            )

        existing_run = self.conn.execute(
            """
            SELECT
                id, scheduled_job_id, job_type, beneficiary_user_id, local_date_key,
                status, attempts, max_attempts, error_message, started_at, finished_at
            FROM job_runs
            WHERE job_type = ? AND beneficiary_user_id = ? AND local_date_key = ?
            """,
            (JOB_TYPE_DAILY_RADAR, user_id, date_key),
        ).fetchone()
        if existing_run and str(existing_run[5]) == "completed":
            res_rows = self.conn.execute(
                """
                SELECT
                    id, job_run_id, beneficiary_user_id, local_date_key, vehicle_id,
                    listing_id, b2b_offer_id, title, sanitized_summary,
                    market_avg_price_minor, offer_price_minor, estimated_profit_minor,
                    currency_code, estimated_margin_pct, ipd_score, status,
                    confidence_score, requires_human_approval, created_at, updated_at
                FROM opportunity_results
                WHERE beneficiary_user_id = ? AND local_date_key = ?
                ORDER BY estimated_margin_pct DESC
                """,
                (user_id, date_key),
            ).fetchall()
            return RadarRunResponse(
                idempotentReplay=True,
                jobRun=self._row_to_job_run(existing_run),
                results=[self._row_to_opportunity_result(r) for r in res_rows],
            )

        now_iso = _utc_now()
        run_id = str(existing_run[0]) if existing_run else f"jrun_{uuid4().hex}"
        if existing_run is None:

            def _init_run() -> None:
                self.conn.execute(
                    """
                    INSERT INTO job_runs (
                        id, scheduled_job_id, job_type, beneficiary_user_id, local_date_key,
                        status, attempts, max_attempts, started_at, created_at
                    ) VALUES (?, ?, ?, ?, ?, 'running', 0, 3, ?, ?)
                    """,
                    (
                        run_id,
                        scheduled_job_id,
                        JOB_TYPE_DAILY_RADAR,
                        user_id,
                        date_key,
                        now_iso,
                        now_iso,
                    ),
                )
                self.conn.commit()

            run_with_lock_retry(_init_run)

        max_attempts = 3
        remaining_sim_failures = max(0, simulated_transient_failures)
        inserted_results: list[OpportunityResultRead] = []
        last_error: str | None = None

        for attempt in range(1, max_attempts + 1):
            try:
                if remaining_sim_failures > 0:
                    remaining_sim_failures -= 1
                    raise RuntimeError("transient_radar_provider_timeout")

                candidates = self._scan_radar_candidates(
                    user_id=user_id,
                    org_id=org_id,
                    prefs=prefs,
                )
                finish_iso = _utc_now()

                def _persist_success(
                    att: int = attempt,
                    cands: list[dict[str, Any]] = candidates,
                    fin: str = finish_iso,
                ) -> None:
                    self.conn.execute(
                        "DELETE FROM opportunity_results WHERE job_run_id = ?",
                        (run_id,),
                    )
                    for item in cands:
                        res_id = f"opres_{uuid4().hex}"
                        self.conn.execute(
                            """
                            INSERT INTO opportunity_results (
                                id, job_run_id, beneficiary_user_id, organization_id,
                                local_date_key, vehicle_id, listing_id, b2b_offer_id,
                                title, sanitized_summary, market_avg_price_minor,
                                offer_price_minor, estimated_profit_minor,
                                estimated_margin_pct, currency_code, ipd_score,
                                confidence_score, status, requires_human_approval,
                                created_at, updated_at
                            ) VALUES (
                                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 1, ?, ?
                            )
                            """,
                            (
                                res_id,
                                run_id,
                                user_id,
                                org_id,
                                date_key,
                                item["vehicle_id"],
                                item["listing_id"],
                                item["b2b_offer_id"],
                                item["title"],
                                item["summary"],
                                item["market_avg_minor"],
                                item["offer_price_minor"],
                                item["profit_minor"],
                                item["margin_pct"],
                                item["currency_code"],
                                item["ipd_score"],
                                item["confidence"],
                                fin,
                                fin,
                            ),
                        )
                    self.conn.execute(
                        """
                        UPDATE job_runs
                        SET status = 'completed', attempts = ?, error_message = NULL,
                            finished_at = ?
                        WHERE id = ?
                        """,
                        (att, fin, run_id),
                    )
                    if scheduled_job_id:
                        self.conn.execute(
                            """
                            UPDATE scheduled_jobs
                            SET last_run_at = ?, last_success_at = ?, updated_at = ?
                            WHERE id = ?
                            """,
                            (fin, fin, fin, scheduled_job_id),
                        )
                    self.conn.commit()

                run_with_lock_retry(_persist_success)
                last_error = None
                break
            except Exception as exc:
                last_error = str(exc)
                fail_iso = _utc_now()
                final_status = "failed" if attempt >= max_attempts else "running"

                def _record_attempt(
                    st: str = final_status,
                    att: int = attempt,
                    err: str | None = last_error,
                    fts: str = fail_iso,
                ) -> None:
                    self.conn.execute(
                        """
                        UPDATE job_runs
                        SET status = ?, attempts = ?, error_message = ?, finished_at = ?
                        WHERE id = ?
                        """,
                        (st, att, err, fts, run_id),
                    )
                    self.conn.commit()

                run_with_lock_retry(_record_attempt)

        run_row = self.conn.execute(
            """
            SELECT
                id, scheduled_job_id, job_type, beneficiary_user_id, local_date_key,
                status, attempts, max_attempts, error_message, started_at, finished_at
            FROM job_runs WHERE id = ?
            """,
            (run_id,),
        ).fetchone()
        if last_error is not None:
            raise DomainApiError(
                502,
                "radar_scan_failed_after_retries",
                f"Falha após {max_attempts} tentativas: {last_error}",
            )

        res_rows = self.conn.execute(
            """
            SELECT
                id, job_run_id, beneficiary_user_id, local_date_key, vehicle_id,
                listing_id, b2b_offer_id, title, sanitized_summary,
                market_avg_price_minor, offer_price_minor, estimated_profit_minor,
                currency_code, estimated_margin_pct, ipd_score, status,
                confidence_score, requires_human_approval, created_at, updated_at
            FROM opportunity_results
            WHERE job_run_id = ?
            ORDER BY estimated_margin_pct DESC
            """,
            (run_id,),
        ).fetchall()
        inserted_results = [self._row_to_opportunity_result(r) for r in res_rows]
        _ = ent
        return RadarRunResponse(
            idempotentReplay=False,
            jobRun=self._row_to_job_run(run_row),
            results=inserted_results,
        )

    def _scan_radar_candidates(
        self,
        *,
        user_id: str,
        org_id: str | None,
        prefs: OpportunityPreferencesRead | None,
    ) -> list[dict[str, Any]]:
        currency = prefs.currency_code if prefs else "BRL"
        min_margin = prefs.min_estimated_margin_pct if prefs else 10.0
        target_makes = {m.lower() for m in prefs.target_makes} if prefs else set()
        target_countries = {c.upper() for c in prefs.target_countries} if prefs else {"BR", "PY"}
        max_price = prefs.max_price_minor if prefs else None

        avg_row = self.conn.execute(
            """
            SELECT AVG(lp.amount_minor)
            FROM listing_prices lp
            JOIN listings l ON l.id = lp.listing_id
            WHERE l.status = 'published' AND lp.is_current = 1 AND lp.currency_code = ?
            """,
            (currency,),
        ).fetchone()
        baseline_avg = int(round(float(avg_row[0]))) if avg_row and avg_row[0] is not None else None

        results: list[dict[str, Any]] = []

        # Candidatos de anúncios públicos ativos (excluindo próprios anúncios do usuário)
        listing_rows = self.conn.execute(
            f"""
            SELECT
                l.id, l.vehicle_id, l.title, l.description, l.country_code,
                lp.amount_minor, lp.currency_code, COALESCE(mk.name, '')
            FROM listings l
            JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
            JOIN vehicles v ON v.id = l.vehicle_id
            {_vehicle_joins_sql("v")}
            WHERE l.status = 'published' AND lp.currency_code = ? AND l.owner_user_id != ?
            ORDER BY l.published_at DESC
            LIMIT 25
            """,
            (currency, user_id),
        ).fetchall()
        for row in listing_rows:
            country = str(row[4]).upper()
            make_name = str(row[7]).lower()
            title = sanitize_untrusted_text(str(row[2]), max_len=120)
            desc = sanitize_untrusted_text(str(row[3]), max_len=200)
            offer_price = int(row[5])
            if target_countries and country not in target_countries:
                continue
            if (
                target_makes
                and make_name not in target_makes
                and not any(tm in title.lower() for tm in target_makes)
            ):
                continue
            if max_price is not None and offer_price > max_price:
                continue
            ref_avg = baseline_avg or int(round(offer_price * 1.15))
            profit = ref_avg - offer_price
            margin_pct = round((profit / ref_avg) * 100.0, 2) if ref_avg > 0 else 0.0
            if margin_pct < min_margin and baseline_avg is not None:
                continue
            results.append(
                {
                    "vehicle_id": str(row[1]),
                    "listing_id": str(row[0]),
                    "b2b_offer_id": None,
                    "title": title,
                    "summary": (
                        f"Anúncio ({country}) analisado de forma consultiva: {desc}"
                        if desc
                        else f"Oportunidade consultiva em {country}."
                    ),
                    "market_avg_minor": ref_avg,
                    "offer_price_minor": offer_price,
                    "profit_minor": profit,
                    "margin_pct": margin_pct,
                    "currency_code": currency,
                    "ipd_score": 1.25,
                    "confidence": 0.78,
                }
            )

        # Candidatos da rede B2B se usuário tiver perfil verificado
        try:
            self._assert_verified_b2b_pro(user_id)
            b2b_rows = self.conn.execute(
                f"""
                SELECT
                    bo.id, bo.vehicle_id, {_vehicle_label_sql("v")},
                    bo.condition_notes, bo.b2b_price_minor, bo.currency_code
                FROM b2b_offers bo
                JOIN vehicles v ON v.id = bo.vehicle_id
                {_vehicle_joins_sql("v")}
                WHERE bo.status = 'active'
                  AND bo.owner_user_id != ?
                  AND bo.currency_code = ?
                  AND (bo.visibility = 'network_verified' OR bo.organization_id = ?)
                LIMIT 15
                """,
                (user_id, currency, org_id or "__none__"),
            ).fetchall()
            for r in b2b_rows:
                price_b2b = int(r[4])
                if max_price is not None and price_b2b > max_price:
                    continue
                ref_avg = baseline_avg or int(round(price_b2b * 1.18))
                profit = ref_avg - price_b2b
                margin_pct = round((profit / ref_avg) * 100.0, 2) if ref_avg > 0 else 0.0
                title = sanitize_untrusted_text(str(r[2]) or "Oferta B2B", max_len=120)
                notes = sanitize_untrusted_text(str(r[3]) if r[3] else "", max_len=180)
                results.append(
                    {
                        "vehicle_id": str(r[1]),
                        "listing_id": None,
                        "b2b_offer_id": str(r[0]),
                        "title": f"[B2B] {title}",
                        "summary": f"Repasse B2B consultivo: {notes}"
                        if notes
                        else "Repasse B2B verificado.",
                        "market_avg_minor": ref_avg,
                        "offer_price_minor": price_b2b,
                        "profit_minor": profit,
                        "margin_pct": margin_pct,
                        "currency_code": currency,
                        "ipd_score": 1.5,
                        "confidence": 0.84,
                    }
                )
        except DomainApiError:
            pass

        # Insights QR Code & Estoque da loja do usuário (somente consultivos)
        if org_id:
            org_listings = self.conn.execute(
                """
                SELECT l.id, l.vehicle_id, l.title, p.amount_minor, p.currency_code,
                       (SELECT COUNT(*) FROM listing_events le
                        WHERE le.listing_id = l.id AND le.event_type = 'view'
                          AND le.source_channel = 'qr_vehicle' AND le.is_bot_filtered = 0),
                       (SELECT COUNT(*) FROM listing_events le
                        WHERE le.listing_id = l.id AND le.event_type = 'whatsapp_click'
                          AND le.is_bot_filtered = 0)
                FROM listings l
                JOIN listing_prices p ON p.listing_id = l.id AND p.is_current = 1
                WHERE l.organization_id = ? AND l.status = 'published'
                LIMIT 10
                """,
                (org_id,),
            ).fetchall()
            for lr in org_listings:
                qr_v = int(lr[5] or 0)
                wa_c = int(lr[6] or 0)
                if qr_v >= 20 and wa_c <= 2:
                    price_val = int(lr[3])
                    clean_title = sanitize_untrusted_text(str(lr[2]), max_len=100)
                    results.append(
                        {
                            "vehicle_id": str(lr[1]),
                            "listing_id": str(lr[0]),
                            "b2b_offer_id": None,
                            "title": f"[QR Loja] {clean_title}",
                            "summary": (
                                f"Recebeu {qr_v} acessos via QR Code e {wa_c} clique(s) de "
                                "contato. Sugere revisão consultiva de preço e condições."
                            ),
                            "market_avg_minor": price_val,
                            "offer_price_minor": price_val,
                            "profit_minor": 0,
                            "margin_pct": 1.0,
                            "currency_code": str(lr[4]),
                            "ipd_score": None,
                            "confidence": 0.85,
                        }
                    )

        results.sort(key=lambda item: float(item["margin_pct"]), reverse=True)
        return results[:10]

    def update_radar_result_status(
        self,
        *,
        user_id: str,
        result_id: str,
        status_value: OpportunityResultStatus,
    ) -> OpportunityResultRead:
        row = self.conn.execute(
            "SELECT beneficiary_user_id FROM opportunity_results WHERE id = ?",
            (result_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Oportunidade não encontrada.")
        if str(row[0]) != user_id and not self._is_platform_admin(user_id):
            raise PermissionDeniedError("Sem permissão para atualizar esta oportunidade.")
        now_iso = _utc_now()

        def _upd() -> None:
            self.conn.execute(
                "UPDATE opportunity_results SET status = ?, updated_at = ? WHERE id = ?",
                (status_value, now_iso, result_id),
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        updated = self.conn.execute(
            """
            SELECT
                id, job_run_id, beneficiary_user_id, local_date_key, vehicle_id,
                listing_id, b2b_offer_id, title, sanitized_summary,
                market_avg_price_minor, offer_price_minor, estimated_profit_minor,
                currency_code, estimated_margin_pct, ipd_score, status,
                confidence_score, requires_human_approval, created_at, updated_at
            FROM opportunity_results
            WHERE id = ?
            """,
            (result_id,),
        ).fetchone()
        return self._row_to_opportunity_result(updated)

    def run_pending_scheduled_radar_jobs(
        self, *, now_utc: datetime | None = None
    ) -> dict[str, Any]:
        """Rotina persistente do worker: executa Radar para jobs ativos elegíveis."""
        now_dt = now_utc or datetime.now(UTC)
        rows = self.conn.execute(
            """
            SELECT id, beneficiary_user_id, timezone, status
            FROM scheduled_jobs
            WHERE job_type = ? AND status = 'active'
            """,
            (JOB_TYPE_DAILY_RADAR,),
        ).fetchall()
        processed = 0
        succeeded = 0
        idempotent_skips = 0
        blocked = 0
        failed = 0

        for r in rows:
            processed += 1
            job_id = str(r[0])
            beneficiary_id = str(r[1])
            tz_name = str(r[2]) or "America/Sao_Paulo"
            ent = self.check_radar_entitlement(beneficiary_id)
            if not ent.has_entitlement:
                blocked += 1
                now_iso = _utc_now()

                def _block(
                    jid: str = job_id, rsn: str = ent.reason_code, ts: str = now_iso
                ) -> None:
                    self.conn.execute(
                        """
                        UPDATE scheduled_jobs
                        SET status = 'blocked_entitlement', pause_reason = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (rsn, ts, jid),
                    )
                    self.conn.commit()

                run_with_lock_retry(_block)
                continue

            date_key = _local_date_for_tz(tz_name, now_dt)
            try:
                resp = self.run_radar_for_user(
                    user_id=beneficiary_id,
                    local_date_key=date_key,
                )
                if resp.idempotent_replay:
                    idempotent_skips += 1
                else:
                    succeeded += 1
            except Exception:
                failed += 1

        return {
            "processed": processed,
            "succeeded": succeeded,
            "idempotentSkips": idempotent_skips,
            "blocked": blocked,
            "failed": failed,
        }

    # ------------------------------------------------------------------
    # 4. Reputação, Moderação e Trust Score
    # ------------------------------------------------------------------

    def _recompute_trust_score(
        self, *, subject_type: SubjectType, subject_id: str
    ) -> TrustScoreRead:
        """Calcula Trust Score 100% independente de planos pagos e zero docs empresariais."""
        now_iso = _utc_now()
        identity_score = 0.0
        branch_score = 0.0
        response_score = 5.0

        if subject_type == "user":
            badge = self.conn.execute(
                """
                SELECT 1 FROM verification_badges
                WHERE subject_type = 'user' AND subject_id = ?
                  AND badge_code = 'identity_verified'
                  AND status = 'active' AND revoked_at IS NULL
                LIMIT 1
                """,
                (subject_id,),
            ).fetchone()
            if badge:
                identity_score = 30.0
            branch_row = self.conn.execute(
                """
                SELECT 1 FROM memberships m
                JOIN branch_physical_verifications bpv ON bpv.organization_id = m.organization_id
                WHERE m.user_id = ? AND m.status = 'active' AND bpv.status = 'approved'
                LIMIT 1
                """,
                (subject_id,),
            ).fetchone()
            if branch_row:
                branch_score = 15.0
            act_row = self.conn.execute(
                """
                SELECT 1 FROM listings WHERE owner_user_id = ? AND status = 'published' LIMIT 1
                """,
                (subject_id,),
            ).fetchone()
            if act_row:
                response_score = 10.0
        else:
            badge = self.conn.execute(
                """
                SELECT 1 FROM memberships m
                JOIN verification_badges vb
                  ON vb.subject_type = 'user' AND vb.subject_id = m.user_id
                WHERE m.organization_id = ? AND m.status = 'active'
                  AND vb.badge_code = 'identity_verified'
                  AND vb.status = 'active' AND vb.revoked_at IS NULL
                LIMIT 1
                """,
                (subject_id,),
            ).fetchone()
            if badge:
                identity_score = 30.0
            branch_row = self.conn.execute(
                """
                SELECT 1 FROM branch_physical_verifications
                WHERE organization_id = ? AND status = 'approved'
                LIMIT 1
                """,
                (subject_id,),
            ).fetchone()
            if branch_row:
                branch_score = 25.0
            act_row = self.conn.execute(
                """
                SELECT 1 FROM crm_activities WHERE organization_id = ? LIMIT 1
                """,
                (subject_id,),
            ).fetchone()
            if act_row:
                response_score = 10.0

        rev_stats = self.conn.execute(
            """
            SELECT COUNT(*), AVG(rating)
            FROM seller_reviews
            WHERE subject_type = ? AND subject_id = ? AND status = 'published'
            """,
            (subject_type, subject_id),
        ).fetchone()
        review_count = int(rev_stats[0]) if rev_stats else 0
        review_avg = float(rev_stats[1]) if (rev_stats and rev_stats[1] is not None) else None
        review_component = round((review_avg / 5.0) * 35.0, 2) if review_avg is not None else 17.5

        total_score = round(
            min(100.0, identity_score + branch_score + review_component + response_score),
            2,
        )
        breakdown = {
            "identityVerifiedComponent": identity_score,
            "physicalBranchComponent": branch_score,
            "reviewAverageComponent": review_component,
            "responseHistoryComponent": response_score,
            "paidPlanBonus": 0.0,
            "corporateDocumentScore": 0.0,
            "independentOfPaidPlans": True,
        }

        def _upsert() -> None:
            existing = self.conn.execute(
                "SELECT id FROM trust_scores WHERE subject_type = ? AND subject_id = ?",
                (subject_type, subject_id),
            ).fetchone()
            if existing:
                self.conn.execute(
                    """
                    UPDATE trust_scores
                    SET score = ?, identity_verified_component = ?,
                        physical_branch_component = ?, review_average_component = ?,
                        review_count = ?, response_history_component = ?,
                        breakdown_json = ?, computed_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        total_score,
                        identity_score,
                        branch_score,
                        review_component,
                        review_count,
                        response_score,
                        json.dumps(breakdown),
                        now_iso,
                        now_iso,
                        str(existing[0]),
                    ),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO trust_scores (
                        id, subject_type, subject_id, score,
                        identity_verified_component, physical_branch_component,
                        review_average_component, review_count, response_history_component,
                        breakdown_json, computed_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"ts_{uuid4().hex}",
                        subject_type,
                        subject_id,
                        total_score,
                        identity_score,
                        branch_score,
                        review_component,
                        review_count,
                        response_score,
                        json.dumps(breakdown),
                        now_iso,
                        now_iso,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        return TrustScoreRead(
            subjectType=subject_type,
            subjectId=subject_id,
            score=total_score,
            identityVerifiedComponent=identity_score,
            physicalBranchComponent=branch_score,
            reviewAverageComponent=review_component,
            reviewCount=review_count,
            responseHistoryComponent=response_score,
            paidPlanBonus=0.0,
            corporateDocumentScore=0.0,
            independentOfPaidPlans=True,
            computedAt=now_iso,
        )

    def _row_to_review(self, row: tuple[Any, ...]) -> SellerReviewRead:
        st_type: SubjectType = "organization" if str(row[1]) == "organization" else "user"
        st_val = str(row[7])
        rev_status: ReviewModerationStatus = (
            st_val if st_val in ("published", "hidden", "removed", "flagged") else "published"
        )
        return SellerReviewRead(
            id=str(row[0]),
            subjectType=st_type,
            subjectId=str(row[2]),
            reviewerUserId=str(row[3]),
            listingId=str(row[4]) if row[4] is not None else None,
            rating=int(row[5]),
            comment=str(row[6]),
            status=rev_status,
            moderationReason=str(row[8]) if row[8] is not None else None,
            moderatedByUserId=str(row[9]) if row[9] is not None else None,
            moderatedAt=str(row[10]) if row[10] is not None else None,
            createdAt=str(row[11]),
        )

    def get_reputation_summary(
        self, *, subject_type: SubjectType, subject_id: str
    ) -> ReputationSummaryResponse:
        score = self._recompute_trust_score(subject_type=subject_type, subject_id=subject_id)
        rows = self.conn.execute(
            """
            SELECT
                id, subject_type, subject_id, reviewer_user_id, listing_id,
                rating, comment, status, moderation_reason,
                moderated_by_user_id, moderated_at, created_at
            FROM seller_reviews
            WHERE subject_type = ? AND subject_id = ? AND status = 'published'
            ORDER BY created_at DESC
            LIMIT 50
            """,
            (subject_type, subject_id),
        ).fetchall()
        return ReputationSummaryResponse(
            trustScore=score,
            reviews=[self._row_to_review(r) for r in rows],
        )

    def create_review(
        self, *, reviewer_user_id: str, payload: SellerReviewCreateRequest
    ) -> SellerReviewRead:
        if payload.subject_type == "user" and payload.subject_id == reviewer_user_id:
            raise DomainApiError(
                422,
                "self_review_forbidden",
                "Não é permitido enviar avaliação para si mesmo.",
            )
        if payload.subject_type == "organization":
            org_row = self.conn.execute(
                "SELECT created_by_user_id FROM organizations WHERE id = ?",
                (payload.subject_id,),
            ).fetchone()
            if org_row and str(org_row[0]) == reviewer_user_id:
                raise DomainApiError(
                    422,
                    "self_review_forbidden",
                    "Criador da organização não pode avaliar a própria loja.",
                )
            member_row = self.conn.execute(
                """
                SELECT 1 FROM memberships
                WHERE organization_id = ? AND user_id = ? AND status = 'active'
                LIMIT 1
                """,
                (payload.subject_id, reviewer_user_id),
            ).fetchone()
            if member_row is not None:
                raise DomainApiError(
                    422,
                    "self_review_forbidden",
                    "Membro ativo não pode avaliar a própria organização.",
                )

        review_id = f"rev_{uuid4().hex}"
        now_iso = _utc_now()
        clean_comment = sanitize_untrusted_text(payload.comment, max_len=900)

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO seller_reviews (
                    id, subject_type, subject_id, reviewer_user_id, listing_id,
                    rating, comment, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)
                """,
                (
                    review_id,
                    payload.subject_type,
                    payload.subject_id,
                    reviewer_user_id,
                    payload.listing_id,
                    payload.rating,
                    clean_comment,
                    now_iso,
                    now_iso,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        self._recompute_trust_score(
            subject_type=payload.subject_type, subject_id=payload.subject_id
        )
        row = self.conn.execute(
            """
            SELECT
                id, subject_type, subject_id, reviewer_user_id, listing_id,
                rating, comment, status, moderation_reason,
                moderated_by_user_id, moderated_at, created_at
            FROM seller_reviews WHERE id = ?
            """,
            (review_id,),
        ).fetchone()
        return self._row_to_review(row)

    def moderate_review(
        self,
        *,
        admin_user_id: str,
        review_id: str,
        payload: SellerReviewModerateRequest,
    ) -> SellerReviewRead:
        if not self._is_platform_admin(admin_user_id):
            raise PermissionDeniedError("Somente administradores podem moderar avaliações.")
        existing = self.conn.execute(
            "SELECT subject_type, subject_id FROM seller_reviews WHERE id = ?",
            (review_id,),
        ).fetchone()
        if existing is None:
            raise ResourceNotFoundError("Avaliação não encontrada.")
        now_iso = _utc_now()

        def _update() -> None:
            self.conn.execute(
                """
                UPDATE seller_reviews
                SET status = ?, moderation_reason = ?, moderated_by_user_id = ?,
                    moderated_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.status,
                    payload.moderation_reason.strip(),
                    admin_user_id,
                    now_iso,
                    now_iso,
                    review_id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        st_type: SubjectType = "organization" if str(existing[0]) == "organization" else "user"
        self._recompute_trust_score(subject_type=st_type, subject_id=str(existing[1]))
        row = self.conn.execute(
            """
            SELECT
                id, subject_type, subject_id, reviewer_user_id, listing_id,
                rating, comment, status, moderation_reason,
                moderated_by_user_id, moderated_at, created_at
            FROM seller_reviews WHERE id = ?
            """,
            (review_id,),
        ).fetchone()
        return self._row_to_review(row)

    # ------------------------------------------------------------------
    # 5. Agentes Consultivos de IA e Cota Server-Side
    # ------------------------------------------------------------------

    def _ensure_ai_agents_seeded(self) -> None:
        now_iso = _utc_now()

        def _seed() -> None:
            self.conn.execute(
                """
                INSERT OR IGNORE INTO features (
                    key, category, name_pt, name_es, description_pt, description_es,
                    value_type, requires_verification, is_premium_flag, created_at
                ) VALUES (
                    ?, 'busca_ia',
                    'Agentes Consultivos de IA (Cota Diária)',
                    'Agentes Consultivos de IA (Cuota Diaria)',
                    'Consultas diárias aos agentes consultivos mantendo aprovação humana.',
                    'Consultas diarias a los agentes consultivos con aprobación humana.',
                    'quota', 0, 1, ?
                )
                """,
                (AI_AGENTS_FEATURE_KEY, now_iso),
            )
            for agent in DEFAULT_AI_AGENTS:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO ai_agents (
                        id, code, name, description, category, min_tier,
                        is_enabled, default_prompt_template, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                    """,
                    (
                        f"agent_{agent['code']}",
                        agent["code"],
                        agent["name"],
                        agent["description"],
                        agent["category"],
                        agent["min_tier"],
                        agent["default_prompt_template"],
                        now_iso,
                        now_iso,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def _resolve_daily_agent_quota(self, user_id: str) -> int:
        now_iso = _utc_now()
        sub = self.conn.execute(
            """
            SELECT plan_code FROM subscriptions
            WHERE user_id = ? AND status = 'active' AND expires_at > ?
            ORDER BY expires_at DESC
            LIMIT 1
            """,
            (user_id, now_iso),
        ).fetchone()
        plan_code = str(sub[0]) if sub else ""
        quota_by_plan = {
            "enterprise": 50,
            "prof_full_premium": 30,
            "prof_plus": 15,
            "prof_basic": 5,
            "individual_premium": 3,
        }
        if plan_code in quota_by_plan:
            return quota_by_plan[plan_code]
        if self._is_platform_admin(user_id):
            return 50
        prof = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND status = 'active'
              AND profile_type IN ('dealer', 'independent_pro', 'workshop')
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return 3 if prof else 1

    def get_ai_agents_catalog(self, *, user_id: str) -> AiAgentCatalogResponse:
        self._ensure_ai_agents_seeded()
        date_key = datetime.now(UTC).strftime("%Y-%m-%d")
        daily_limit = self._resolve_daily_agent_quota(user_id)
        usage_row = self.conn.execute(
            """
            SELECT used_count FROM usage_counters
            WHERE subject_type = 'user' AND subject_id = ?
              AND feature_key = ? AND period_key = ?
            """,
            (user_id, AI_AGENTS_FEATURE_KEY, date_key),
        ).fetchone()
        used_today = int(usage_row[0]) if usage_row else 0

        agent_rows = self.conn.execute(
            """
            SELECT id, code, name, description, category, min_tier, is_enabled
            FROM ai_agents
            ORDER BY code ASC
            """
        ).fetchall()
        rec_rows = self.conn.execute(
            """
            SELECT
                id, agent_id, subject_type, subject_id, recommendation_title,
                recommendation_body, requires_human_approval, status, created_at
            FROM ai_recommendations
            WHERE user_id = ?
            ORDER BY created_at DESC
            LIMIT 10
            """,
            (user_id,),
        ).fetchall()
        log_rows = self.conn.execute(
            """
            SELECT
                id, agent_id, date_key, input_sanitized, output_summary,
                quota_used_after, quota_limit, requires_human_approval, status, created_at
            FROM ai_execution_logs
            WHERE user_id = ?
            ORDER BY created_at DESC
            LIMIT 10
            """,
            (user_id,),
        ).fetchall()

        return AiAgentCatalogResponse(
            agents=[
                AiAgentRead(
                    id=str(r[0]),
                    code=str(r[1]),
                    name=str(r[2]),
                    description=str(r[3]),
                    category=str(r[4]),
                    minTier=str(r[5]),
                    isEnabled=bool(r[6]),
                )
                for r in agent_rows
            ],
            dailyQuotaLimit=daily_limit,
            dailyQuotaUsed=used_today,
            recentRecommendations=[
                AiRecommendationRead(
                    id=str(r[0]),
                    agentId=str(r[1]),
                    subjectType=str(r[2]),
                    subjectId=str(r[3]),
                    recommendationTitle=str(r[4]),
                    recommendationBody=str(r[5]),
                    requiresHumanApproval=bool(r[6]),
                    status=str(r[7]),
                    createdAt=str(r[8]),
                )
                for r in rec_rows
            ],
            recentLogs=[
                AiExecutionLogRead(
                    id=str(r[0]),
                    agentId=str(r[1]),
                    dateKey=str(r[2]),
                    inputSanitized=str(r[3]),
                    outputSummary=str(r[4]),
                    quotaUsedAfter=int(r[5]),
                    quotaLimit=int(r[6]),
                    requiresHumanApproval=bool(r[7]),
                    status=str(r[8]),
                    createdAt=str(r[9]),
                )
                for r in log_rows
            ],
        )

    def run_ai_agent(self, *, user_id: str, payload: AiAgentRunRequest) -> AiAgentRunResponse:
        self._ensure_ai_agents_seeded()
        agent_row = self.conn.execute(
            """
            SELECT id, code, name, description, category, min_tier, is_enabled
            FROM ai_agents WHERE code = ?
            """,
            (payload.agent_code,),
        ).fetchone()
        if agent_row is None or not bool(agent_row[6]):
            raise ResourceNotFoundError("Agente de IA não encontrado ou inativo.")

        agent = AiAgentRead(
            id=str(agent_row[0]),
            code=str(agent_row[1]),
            name=str(agent_row[2]),
            description=str(agent_row[3]),
            category=str(agent_row[4]),
            minTier=str(agent_row[5]),
            isEnabled=bool(agent_row[6]),
        )
        org_id = self._resolve_user_org_id(user_id)
        date_key = datetime.now(UTC).strftime("%Y-%m-%d")
        daily_limit = self._resolve_daily_agent_quota(user_id)

        usage_row = self.conn.execute(
            """
            SELECT id, used_count FROM usage_counters
            WHERE subject_type = 'user' AND subject_id = ?
              AND feature_key = ? AND period_key = ?
            """,
            (user_id, AI_AGENTS_FEATURE_KEY, date_key),
        ).fetchone()
        used_before = int(usage_row[1]) if usage_row else 0
        if used_before >= daily_limit:
            raise DomainApiError(
                429,
                "ai_daily_quota_exceeded",
                f"Cota diária de agentes IA esgotada ({used_before}/{daily_limit}).",
            )

        clean_prompt = sanitize_untrusted_text(payload.prompt, max_len=400)
        new_used = used_before + 1
        now_iso = _utc_now()
        rec_id = f"airec_{uuid4().hex}"
        log_id = f"ailog_{uuid4().hex}"
        rec_title = f"[{agent.name}] Parecer consultivo para {payload.subject_type}"
        rec_body = (
            f"Análise consultiva sobre '{clean_prompt}'. "
            "Nenhuma ação financeira ou de negociação é executada automaticamente; "
            "validação e decisão permanecem humanas."
        )
        output_summary = (
            f"Parecer gerado para '{clean_prompt}' "
            f"(cota {new_used}/{daily_limit}, aprovação humana pendente)."
        )

        def _persist() -> None:
            if usage_row:
                self.conn.execute(
                    "UPDATE usage_counters SET used_count = ?, updated_at = ? WHERE id = ?",
                    (new_used, now_iso, str(usage_row[0])),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO usage_counters (
                        id, subject_type, subject_id, feature_key,
                        period_key, used_count, updated_at
                    ) VALUES (?, 'user', ?, ?, ?, ?, ?)
                    """,
                    (
                        f"uc_{uuid4().hex}",
                        user_id,
                        AI_AGENTS_FEATURE_KEY,
                        date_key,
                        new_used,
                        now_iso,
                    ),
                )
            self.conn.execute(
                """
                INSERT INTO ai_recommendations (
                    id, agent_id, user_id, organization_id, subject_type, subject_id,
                    recommendation_title, recommendation_body, requires_human_approval,
                    status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending_review', ?)
                """,
                (
                    rec_id,
                    agent.id,
                    user_id,
                    org_id,
                    payload.subject_type,
                    payload.subject_id,
                    rec_title,
                    rec_body,
                    now_iso,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO ai_execution_logs (
                    id, agent_id, user_id, organization_id, date_key, input_sanitized,
                    output_summary, quota_used_after, quota_limit,
                    requires_human_approval, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'completed', ?)
                """,
                (
                    log_id,
                    agent.id,
                    user_id,
                    org_id,
                    date_key,
                    clean_prompt,
                    output_summary,
                    new_used,
                    daily_limit,
                    now_iso,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_persist)
        return AiAgentRunResponse(
            agent=agent,
            recommendation=AiRecommendationRead(
                id=rec_id,
                agentId=agent.id,
                subjectType=payload.subject_type,
                subjectId=payload.subject_id,
                recommendationTitle=rec_title,
                recommendationBody=rec_body,
                requiresHumanApproval=True,
                status="pending_review",
                createdAt=now_iso,
            ),
            executionLog=AiExecutionLogRead(
                id=log_id,
                agentId=agent.id,
                dateKey=date_key,
                inputSanitized=clean_prompt,
                outputSummary=output_summary,
                quotaUsedAfter=new_used,
                quotaLimit=daily_limit,
                requiresHumanApproval=True,
                status="completed",
                createdAt=now_iso,
            ),
            dailyQuotaLimit=daily_limit,
            dailyQuotaUsed=new_used,
        )
