"""Schemas Pydantic (OpenAPI camelCase) para Inteligência IPD, B2B, Radar e Reputação."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

CurrencyCode = Literal["BRL", "PYG", "USD"]
IntelligenceTier = Literal["GUEST", "INDIVIDUAL", "PROFESSIONAL"]
IpdStatus = Literal["no_supply", "high_demand", "balanced", "high_supply"]
B2bVisibility = Literal["internal", "network_verified"]
OpportunityResultStatus = Literal["new", "reviewed", "dismissed", "archived"]
SubjectType = Literal["user", "organization"]
ReviewModerationStatus = Literal["published", "hidden", "removed", "flagged"]


class MarketBreakdownItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    country_code: str = Field(alias="countryCode")
    make: str
    supply_count: int = Field(alias="supplyCount")
    avg_price_minor: int | None = Field(alias="avgPriceMinor")
    currency_code: str = Field(alias="currencyCode")


class MarketIntelligenceResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    tier: IntelligenceTier
    country_code: str | None = Field(alias="countryCode")
    make: str | None
    model: str | None
    currency_code: CurrencyCode = Field(alias="currencyCode")
    active_supply_count: int = Field(alias="activeSupplyCount")
    unique_interested_users: int | None = Field(alias="uniqueInterestedUsers")
    ipd_value: float | None = Field(alias="ipdValue")
    ipd_status: IpdStatus = Field(alias="ipdStatus")
    sample_count: int = Field(alias="sampleCount")
    insufficient_data: bool = Field(alias="insufficientData")
    avg_price_minor: int | None = Field(alias="avgPriceMinor")
    min_price_minor: int | None = Field(alias="minPriceMinor")
    max_price_minor: int | None = Field(alias="maxPriceMinor")
    tier_notice: str = Field(alias="tierNotice")
    breakdown: list[MarketBreakdownItem]


class AcquisitionEvaluateRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    vehicle_title: str = Field(alias="vehicleTitle", min_length=2, max_length=140)
    currency_code: CurrencyCode = Field(alias="currencyCode", default="BRL")
    asking_price_minor: int = Field(alias="askingPriceMinor", ge=0)
    reconditioning_cost_minor: int = Field(alias="reconditioningCostMinor", default=0, ge=0)
    logistics_cost_minor: int = Field(alias="logisticsCostMinor", default=0, ge=0)
    taxes_and_fees_minor: int = Field(alias="taxesAndFeesMinor", default=0, ge=0)
    estimated_market_resale_minor: int = Field(alias="estimatedMarketResaleMinor", gt=0)
    expected_days_in_stock: int = Field(alias="expectedDaysInStock", default=30, ge=1, le=730)
    holding_daily_cost_minor: int = Field(alias="holdingDailyCostMinor", default=0, ge=0)


class AcquisitionEvaluateResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    vehicle_title: str = Field(alias="vehicleTitle")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    asking_price_minor: int = Field(alias="askingPriceMinor")
    holding_cost_total_minor: int = Field(alias="holdingCostTotalMinor")
    total_acquisition_cost_minor: int = Field(alias="totalAcquisitionCostMinor")
    estimated_market_resale_minor: int = Field(alias="estimatedMarketResaleMinor")
    estimated_net_profit_minor: int = Field(alias="estimatedNetProfitMinor")
    estimated_margin_pct: float = Field(alias="estimatedMarginPct")
    roi_pct: float = Field(alias="roiPct")
    verdict: Literal["recommended", "caution", "reject"]
    requires_human_approval: bool = Field(alias="requiresHumanApproval", default=True)


class B2bOfferCreateRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    vehicle_id: str = Field(alias="vehicleId", min_length=1)
    listing_id: str | None = Field(alias="listingId", default=None)
    branch_id: str | None = Field(alias="branchId", default=None)
    visibility: B2bVisibility = Field(default="network_verified")
    b2b_price_minor: int = Field(alias="b2bPriceMinor", gt=0)
    currency_code: CurrencyCode = Field(alias="currencyCode", default="BRL")
    condition_notes: str | None = Field(alias="conditionNotes", default=None, max_length=600)


class B2bOfferRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    organization_id: str | None = Field(alias="organizationId")
    organization_name: str | None = Field(alias="organizationName")
    branch_id: str | None = Field(alias="branchId")
    owner_user_id: str = Field(alias="ownerUserId")
    vehicle_id: str = Field(alias="vehicleId")
    vehicle_label: str = Field(alias="vehicleLabel")
    listing_id: str | None = Field(alias="listingId")
    visibility: B2bVisibility
    b2b_price_minor: int = Field(alias="b2bPriceMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    condition_notes: str | None = Field(alias="conditionNotes")
    status: str
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")


class RadarEntitlementRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    has_entitlement: bool = Field(alias="hasEntitlement")
    reason_code: str = Field(alias="reasonCode")
    subscription_status: str | None = Field(alias="subscriptionStatus")
    plan_code: str | None = Field(alias="planCode")
    expires_at: str | None = Field(alias="expiresAt")


class OpportunityPreferencesRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    user_id: str = Field(alias="userId")
    organization_id: str | None = Field(alias="organizationId")
    is_enabled: bool = Field(alias="isEnabled")
    target_countries: list[str] = Field(alias="targetCountries")
    target_makes: list[str] = Field(alias="targetMakes")
    target_models: list[str] = Field(alias="targetModels")
    max_price_minor: int | None = Field(alias="maxPriceMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    min_estimated_margin_pct: float = Field(alias="minEstimatedMarginPct")
    preferred_fuel_types: list[str] = Field(alias="preferredFuelTypes")
    preferred_transmissions: list[str] = Field(alias="preferredTransmissions")
    min_year: int | None = Field(alias="minYear")
    max_year: int | None = Field(alias="maxYear")
    timezone: str
    updated_at: str = Field(alias="updatedAt")


class OpportunityPreferencesUpsertRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    is_enabled: bool = Field(alias="isEnabled", default=True)
    target_countries: list[str] = Field(
        alias="targetCountries", default_factory=lambda: ["BR", "PY"]
    )
    target_makes: list[str] = Field(alias="targetMakes", default_factory=list)
    target_models: list[str] = Field(alias="targetModels", default_factory=list)
    max_price_minor: int | None = Field(alias="maxPriceMinor", default=None, ge=0)
    currency_code: CurrencyCode = Field(alias="currencyCode", default="BRL")
    min_estimated_margin_pct: float = Field(
        alias="minEstimatedMarginPct", default=10.0, ge=0.0, le=95.0
    )
    preferred_fuel_types: list[str] = Field(alias="preferredFuelTypes", default_factory=list)
    preferred_transmissions: list[str] = Field(alias="preferredTransmissions", default_factory=list)
    min_year: int | None = Field(alias="minYear", default=None, ge=1950, le=2035)
    max_year: int | None = Field(alias="maxYear", default=None, ge=1950, le=2035)
    timezone: str = Field(default="America/Sao_Paulo", min_length=3, max_length=64)


class ScheduledJobRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    job_type: str = Field(alias="jobType")
    beneficiary_user_id: str = Field(alias="beneficiaryUserId")
    status: str
    cron_expression: str = Field(alias="cronExpression")
    timezone: str
    next_run_at: str | None = Field(alias="nextRunAt")
    last_run_at: str | None = Field(alias="lastRunAt")
    last_success_at: str | None = Field(alias="lastSuccessAt")
    pause_reason: str | None = Field(alias="pauseReason")


class JobRunRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    scheduled_job_id: str | None = Field(alias="scheduledJobId")
    job_type: str = Field(alias="jobType")
    beneficiary_user_id: str = Field(alias="beneficiaryUserId")
    local_date_key: str = Field(alias="localDateKey")
    status: str
    attempts: int
    max_attempts: int = Field(alias="maxAttempts")
    error_message: str | None = Field(alias="errorMessage")
    started_at: str | None = Field(alias="startedAt")
    finished_at: str | None = Field(alias="finishedAt")


class OpportunityResultRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    job_run_id: str | None = Field(alias="jobRunId")
    beneficiary_user_id: str = Field(alias="beneficiaryUserId")
    local_date_key: str = Field(alias="localDateKey")
    vehicle_id: str | None = Field(alias="vehicleId")
    listing_id: str | None = Field(alias="listingId")
    b2b_offer_id: str | None = Field(alias="b2bOfferId")
    title: str
    sanitized_summary: str = Field(alias="sanitizedSummary")
    market_avg_price_minor: int | None = Field(alias="marketAvgPriceMinor")
    offer_price_minor: int = Field(alias="offerPriceMinor")
    estimated_profit_minor: int = Field(alias="estimatedProfitMinor")
    estimated_margin_pct: float = Field(alias="estimatedMarginPct")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    ipd_score: float | None = Field(alias="ipdScore")
    confidence_score: float = Field(alias="confidenceScore")
    status: OpportunityResultStatus
    requires_human_approval: bool = Field(alias="requiresHumanApproval")
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")


class RadarOverviewResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    entitlement: RadarEntitlementRead
    preferences: OpportunityPreferencesRead | None
    scheduled_job: ScheduledJobRead | None = Field(alias="scheduledJob")
    recent_runs: list[JobRunRead] = Field(alias="recentRuns")
    results: list[OpportunityResultRead]


class RadarRunRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    local_date_key: str | None = Field(
        alias="localDateKey", default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"
    )


class RadarRunResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    idempotent_replay: bool = Field(alias="idempotentReplay")
    job_run: JobRunRead = Field(alias="jobRun")
    results: list[OpportunityResultRead]


class RadarResultStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    status: OpportunityResultStatus


class SellerReviewCreateRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    subject_type: SubjectType = Field(alias="subjectType")
    subject_id: str = Field(alias="subjectId", min_length=1)
    listing_id: str | None = Field(alias="listingId", default=None)
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=3, max_length=1000)


class SellerReviewModerateRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    status: ReviewModerationStatus
    moderation_reason: str = Field(alias="moderationReason", min_length=3, max_length=500)


class SellerReviewRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    subject_type: SubjectType = Field(alias="subjectType")
    subject_id: str = Field(alias="subjectId")
    reviewer_user_id: str = Field(alias="reviewerUserId")
    listing_id: str | None = Field(alias="listingId")
    rating: int
    comment: str
    status: ReviewModerationStatus
    moderation_reason: str | None = Field(alias="moderationReason")
    moderated_by_user_id: str | None = Field(alias="moderatedByUserId")
    moderated_at: str | None = Field(alias="moderatedAt")
    created_at: str = Field(alias="createdAt")


class TrustScoreRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    subject_type: SubjectType = Field(alias="subjectType")
    subject_id: str = Field(alias="subjectId")
    score: float
    identity_verified_component: float = Field(alias="identityVerifiedComponent")
    physical_branch_component: float = Field(alias="physicalBranchComponent")
    review_average_component: float = Field(alias="reviewAverageComponent")
    review_count: int = Field(alias="reviewCount")
    response_history_component: float = Field(alias="responseHistoryComponent")
    paid_plan_bonus: float = Field(alias="paidPlanBonus", default=0.0)
    corporate_document_score: float = Field(alias="corporateDocumentScore", default=0.0)
    independent_of_paid_plans: bool = Field(alias="independentOfPaidPlans", default=True)
    computed_at: str = Field(alias="computedAt")


class ReputationSummaryResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    trust_score: TrustScoreRead = Field(alias="trustScore")
    reviews: list[SellerReviewRead]


class AiAgentRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    code: str
    name: str
    description: str
    category: str
    min_tier: str = Field(alias="minTier")
    is_enabled: bool = Field(alias="isEnabled")


class AiRecommendationRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    agent_id: str = Field(alias="agentId")
    subject_type: str = Field(alias="subjectType")
    subject_id: str = Field(alias="subjectId")
    recommendation_title: str = Field(alias="recommendationTitle")
    recommendation_body: str = Field(alias="recommendationBody")
    requires_human_approval: bool = Field(alias="requiresHumanApproval")
    status: str
    created_at: str = Field(alias="createdAt")


class AiExecutionLogRead(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    agent_id: str = Field(alias="agentId")
    date_key: str = Field(alias="dateKey")
    input_sanitized: str = Field(alias="inputSanitized")
    output_summary: str = Field(alias="outputSummary")
    quota_used_after: int = Field(alias="quotaUsedAfter")
    quota_limit: int = Field(alias="quotaLimit")
    requires_human_approval: bool = Field(alias="requiresHumanApproval")
    status: str
    created_at: str = Field(alias="createdAt")


class AiAgentCatalogResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    agents: list[AiAgentRead]
    daily_quota_limit: int = Field(alias="dailyQuotaLimit")
    daily_quota_used: int = Field(alias="dailyQuotaUsed")
    recent_recommendations: list[AiRecommendationRead] = Field(alias="recentRecommendations")
    recent_logs: list[AiExecutionLogRead] = Field(alias="recentLogs")


class AiAgentRunRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    agent_code: str = Field(alias="agentCode", min_length=2)
    subject_type: str = Field(alias="subjectType", default="market")
    subject_id: str = Field(alias="subjectId", default="general")
    prompt: str = Field(min_length=2, max_length=600)


class AiAgentRunResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    agent: AiAgentRead
    recommendation: AiRecommendationRead
    execution_log: AiExecutionLogRead = Field(alias="executionLog")
    daily_quota_limit: int = Field(alias="dailyQuotaLimit")
    daily_quota_used: int = Field(alias="dailyQuotaUsed")
