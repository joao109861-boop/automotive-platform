"""Schemas Pydantic (OpenAPI camelCase) para Estoque, Transferências, Vendas e CRM."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

StockCategory = Literal["owned", "consigned", "intermediated", "shared", "virtual"]
StockStatus = Literal["in_stock", "reserved", "sold", "returned", "withdrawn", "transferred"]
ExitReason = Literal["sale", "return", "withdrawal", "transfer", "other"]
CurrencyCode = Literal["BRL", "PYG", "USD"]
CrmStage = Literal[
    "interest",
    "contact_confirmed",
    "qualification",
    "proposal",
    "negotiation",
    "won",
    "lost",
]
CrmActivityType = Literal[
    "whatsapp_click",
    "contact_confirmed",
    "call",
    "visit",
    "test_drive",
    "follow_up",
    "proposal_sent",
    "note",
    "stage_change",
]


class InventoryMovementRead(BaseModel):
    id: str
    period_id: str = Field(alias="periodId")
    organization_id: str | None = Field(alias="organizationId")
    branch_id: str | None = Field(alias="branchId")
    vehicle_id: str = Field(alias="vehicleId")
    movement_type: str = Field(alias="movementType")
    occurred_at: str = Field(alias="occurredAt")
    actor_user_id: str | None = Field(alias="actorUserId")
    reason: str | None
    metadata: dict[str, Any] | None = None
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class InventoryPeriodRead(BaseModel):
    id: str
    organization_id: str | None = Field(alias="organizationId")
    owner_user_id: str = Field(alias="ownerUserId")
    branch_id: str | None = Field(alias="branchId")
    branch_name: str | None = Field(alias="branchName")
    vehicle_id: str = Field(alias="vehicleId")
    vehicle_label: str = Field(alias="vehicleLabel")
    cycle_number: int = Field(alias="cycleNumber")
    origin_cycle_id: str | None = Field(alias="originCycleId")
    stock_category: StockCategory = Field(alias="stockCategory")
    third_party_authorization_ref: str | None = Field(alias="thirdPartyAuthorizationRef")
    third_party_authorization_expires_at: str | None = Field(
        alias="thirdPartyAuthorizationExpiresAt"
    )
    stock_status: StockStatus = Field(alias="stockStatus")
    stock_entry_at: str = Field(alias="stockEntryAt")
    stock_exit_at: str | None = Field(alias="stockExitAt")
    exit_reason: ExitReason | None = Field(alias="exitReason")
    listing_id: str | None = Field(alias="listingId")
    listing_published_at: str | None = Field(alias="listingPublishedAt")
    sale_at: str | None = Field(alias="saleAt")
    elapsed_hours: float = Field(alias="elapsedHours")
    elapsed_days: float = Field(alias="elapsedDays")
    consolidated_elapsed_days: float = Field(alias="consolidatedElapsedDays")
    aging_bucket: str = Field(alias="agingBucket")
    listing_active_days: float | None = Field(alias="listingActiveDays")
    acquisition_cost_minor: int | None = Field(alias="acquisitionCostMinor")
    prep_cost_minor: int | None = Field(alias="prepCostMinor")
    holding_daily_cost_minor: int | None = Field(alias="holdingDailyCostMinor")
    holding_cost_accumulated_minor: int | None = Field(alias="holdingCostAccumulatedMinor")
    asking_price_minor: int | None = Field(alias="askingPriceMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    retroactive_reason: str | None = Field(alias="retroactiveReason")
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class InventoryPeriodCreateRequest(BaseModel):
    organization_id: str | None = Field(default=None, alias="organizationId")
    branch_id: str | None = Field(default=None, alias="branchId")
    vehicle_id: str = Field(alias="vehicleId", min_length=1)
    stock_category: StockCategory = Field(default="owned", alias="stockCategory")
    third_party_authorization_ref: str | None = Field(
        default=None, alias="thirdPartyAuthorizationRef", max_length=160
    )
    third_party_authorization_expires_at: str | None = Field(
        default=None, alias="thirdPartyAuthorizationExpiresAt"
    )
    stock_entry_at: str | None = Field(default=None, alias="stockEntryAt")
    retroactive_reason: str | None = Field(default=None, alias="retroactiveReason", max_length=300)
    listing_id: str | None = Field(default=None, alias="listingId")
    acquisition_cost_minor: int | None = Field(default=None, ge=0, alias="acquisitionCostMinor")
    prep_cost_minor: int = Field(default=0, ge=0, alias="prepCostMinor")
    holding_daily_cost_minor: int = Field(default=0, ge=0, alias="holdingDailyCostMinor")
    asking_price_minor: int | None = Field(default=None, ge=0, alias="askingPriceMinor")
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")

    model_config = {"populate_by_name": True}


class InventoryStatusUpdateRequest(BaseModel):
    stock_status: Literal["in_stock", "reserved"] = Field(alias="stockStatus")
    reason: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class InventoryTransferRequest(BaseModel):
    target_branch_id: str = Field(alias="targetBranchId", min_length=1)
    transfer_at: str | None = Field(default=None, alias="transferAt")
    reason: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class InventoryTransferResponse(BaseModel):
    closed_origin_period: InventoryPeriodRead = Field(alias="closedOriginPeriod")
    opened_destination_period: InventoryPeriodRead = Field(alias="openedDestinationPeriod")

    model_config = {"populate_by_name": True}


class InventoryExitRequest(BaseModel):
    stock_exit_at: str | None = Field(default=None, alias="stockExitAt")
    exit_reason: Literal["sale", "return", "withdrawal", "other"] = Field(alias="exitReason")
    notes: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class SalesRecordCreateRequest(BaseModel):
    organization_id: str | None = Field(default=None, alias="organizationId")
    branch_id: str | None = Field(default=None, alias="branchId")
    period_id: str | None = Field(default=None, alias="periodId")
    lead_id: str | None = Field(default=None, alias="leadId")
    vehicle_id: str = Field(alias="vehicleId", min_length=1)
    sale_at: str | None = Field(default=None, alias="saleAt")
    sale_price_minor: int = Field(gt=0, alias="salePriceMinor")
    discount_minor: int = Field(default=0, ge=0, alias="discountMinor")
    acquisition_cost_minor: int = Field(default=0, ge=0, alias="acquisitionCostMinor")
    prep_cost_minor: int = Field(default=0, ge=0, alias="prepCostMinor")
    holding_cost_minor: int = Field(default=0, ge=0, alias="holdingCostMinor")
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    confirm_physical_exit: bool = Field(default=False, alias="confirmPhysicalExit")
    stock_exit_at: str | None = Field(default=None, alias="stockExitAt")
    notes: str | None = Field(default=None, max_length=400)

    model_config = {"populate_by_name": True}


class SalesRecordRead(BaseModel):
    id: str
    organization_id: str | None = Field(alias="organizationId")
    branch_id: str | None = Field(alias="branchId")
    period_id: str | None = Field(alias="periodId")
    lead_id: str | None = Field(alias="leadId")
    vehicle_id: str = Field(alias="vehicleId")
    sale_at: str = Field(alias="saleAt")
    sale_price_minor: int = Field(alias="salePriceMinor")
    discount_minor: int = Field(alias="discountMinor")
    gross_profit_minor: int | None = Field(alias="grossProfitMinor")
    margin_pct: float | None = Field(alias="marginPct")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    physical_exit_confirmed: bool = Field(alias="physicalExitConfirmed")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class AgingBucketRead(BaseModel):
    bucket: str
    count: int
    owned_count: int = Field(alias="ownedCount")
    consigned_count: int = Field(alias="consignedCount")
    owned_capital_minor: int | None = Field(alias="ownedCapitalMinor")
    consigned_capital_minor: int | None = Field(alias="consignedCapitalMinor")

    model_config = {"populate_by_name": True}


class FinancialBreakdownItemRead(BaseModel):
    label: str
    sales_count: int = Field(alias="salesCount")
    revenue_minor: int = Field(alias="revenueMinor")
    gross_profit_minor: int = Field(alias="grossProfitMinor")

    model_config = {"populate_by_name": True}


class FinancialSummaryRead(BaseModel):
    access_restricted: bool = Field(alias="accessRestricted")
    sales_count: int = Field(alias="salesCount")
    declared_revenue_minor: int | None = Field(alias="declaredRevenueMinor")
    gross_profit_minor: int | None = Field(alias="grossProfitMinor")
    average_margin_pct: float | None = Field(alias="averageMarginPct")
    average_ticket_minor: int | None = Field(alias="averageTicketMinor")
    total_discounts_minor: int | None = Field(alias="totalDiscountsMinor")
    owned_immobilized_capital_minor: int | None = Field(alias="ownedImmobilizedCapitalMinor")
    consigned_immobilized_capital_minor: int | None = Field(
        alias="consignedImmobilizedCapitalMinor"
    )
    by_branch: list[FinancialBreakdownItemRead] = Field(alias="byBranch")
    by_seller: list[FinancialBreakdownItemRead] = Field(alias="bySeller")

    model_config = {"populate_by_name": True}


class AnalyticsSummaryRead(BaseModel):
    listing_views: int = Field(alias="listingViews")
    listing_whatsapp_clicks: int = Field(alias="listingWhatsappClicks")
    listing_shares: int = Field(default=0, alias="listingShares")
    listing_compares: int = Field(default=0, alias="listingCompares")
    listing_favorites: int = Field(default=0, alias="listingFavorites")
    unique_visitors: int = Field(default=0, alias="uniqueVisitors")
    store_views: int = Field(alias="storeViews")
    store_whatsapp_clicks: int = Field(alias="storeWhatsappClicks")
    contact_revealed: int = Field(default=0, alias="contactRevealed")
    ctr_pct: float | None = Field(alias="ctrPct")
    zero_result_searches: int = Field(alias="zeroResultSearches")
    top_search_queries: list[str] = Field(alias="topSearchQueries")

    model_config = {"populate_by_name": True}


class InventoryDashboardResponse(BaseModel):
    reference_at: str = Field(alias="referenceAt")
    active_count: int = Field(alias="activeCount")
    active_average_days: float | None = Field(alias="activeAverageDays")
    active_median_days: float | None = Field(alias="activeMedianDays")
    insufficient_active_data: bool = Field(alias="insufficientActiveData")
    sold_count: int = Field(alias="soldCount")
    sold_average_days: float | None = Field(alias="soldAverageDays")
    sold_median_days: float | None = Field(alias="soldMedianDays")
    insufficient_sold_data: bool = Field(alias="insufficientSoldData")
    other_exits_count: int = Field(alias="otherExitsCount")
    aging_buckets: list[AgingBucketRead] = Field(alias="agingBuckets")
    oldest_active_assets: list[InventoryPeriodRead] = Field(alias="oldestActiveAssets")
    low_rotation_alerts: list[InventoryPeriodRead] = Field(alias="lowRotationAlerts")
    financial_summary: FinancialSummaryRead = Field(alias="financialSummary")
    analytics_summary: AnalyticsSummaryRead = Field(alias="analyticsSummary")

    model_config = {"populate_by_name": True}


class CrmContactCreateRequest(BaseModel):
    organization_id: str | None = Field(default=None, alias="organizationId")
    name: str = Field(min_length=2, max_length=120)
    phone_e164: str | None = Field(default=None, alias="phoneE164", max_length=32)
    email: str | None = Field(default=None, max_length=160)
    city: str | None = Field(default=None, max_length=80)
    country_code: Literal["BR", "PY"] = Field(default="BR", alias="countryCode")
    origin_channel: str = Field(default="whatsapp", alias="originChannel", max_length=40)

    model_config = {"populate_by_name": True}


class CrmContactRead(BaseModel):
    id: str
    organization_id: str | None = Field(alias="organizationId")
    name: str
    phone_e164: str | None = Field(alias="phoneE164")
    email: str | None
    city: str | None
    country_code: str = Field(alias="countryCode")
    origin_channel: str = Field(alias="originChannel")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class CrmActivityRead(BaseModel):
    id: str
    lead_id: str = Field(alias="leadId")
    activity_type: CrmActivityType = Field(alias="activityType")
    summary: str
    whatsapp_payload_text: str | None = Field(alias="whatsappPayloadText")
    scheduled_for: str | None = Field(alias="scheduledFor")
    completed_at: str | None = Field(alias="completedAt")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class CrmActivityCreateRequest(BaseModel):
    activity_type: CrmActivityType = Field(alias="activityType")
    summary: str = Field(min_length=3, max_length=400)
    scheduled_for: str | None = Field(default=None, alias="scheduledFor")

    model_config = {"populate_by_name": True}


class CrmLeadCreateRequest(BaseModel):
    organization_id: str | None = Field(default=None, alias="organizationId")
    branch_id: str | None = Field(default=None, alias="branchId")
    contact_id: str = Field(alias="contactId", min_length=1)
    vehicle_id: str | None = Field(default=None, alias="vehicleId")
    listing_id: str | None = Field(default=None, alias="listingId")
    assigned_user_id: str | None = Field(default=None, alias="assignedUserId")
    budget_min_minor: int | None = Field(default=None, ge=0, alias="budgetMinMinor")
    budget_max_minor: int | None = Field(default=None, ge=0, alias="budgetMaxMinor")
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    has_trade_in: bool = Field(default=False, alias="hasTradeIn")
    trade_in_notes: str | None = Field(default=None, alias="tradeInNotes", max_length=300)

    model_config = {"populate_by_name": True}


class CrmLeadUpdateRequest(BaseModel):
    stage: CrmStage | None = None
    assigned_user_id: str | None = Field(default=None, alias="assignedUserId")
    branch_id: str | None = Field(default=None, alias="branchId")
    loss_reason: str | None = Field(default=None, alias="lossReason", max_length=300)
    note: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class CrmLeadRead(BaseModel):
    id: str
    organization_id: str | None = Field(alias="organizationId")
    branch_id: str | None = Field(alias="branchId")
    contact_id: str = Field(alias="contactId")
    contact_name: str = Field(alias="contactName")
    contact_phone: str | None = Field(alias="contactPhone")
    assigned_user_id: str | None = Field(alias="assignedUserId")
    vehicle_id: str | None = Field(alias="vehicleId")
    listing_id: str | None = Field(alias="listingId")
    stage: CrmStage
    budget_min_minor: int | None = Field(alias="budgetMinMinor")
    budget_max_minor: int | None = Field(alias="budgetMaxMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    has_trade_in: bool = Field(alias="hasTradeIn")
    trade_in_notes: str | None = Field(alias="tradeInNotes")
    loss_reason: str | None = Field(alias="lossReason")
    whatsapp_click_count: int = Field(alias="whatsappClickCount")
    last_activity_at: str = Field(alias="lastActivityAt")
    recent_activities: list[CrmActivityRead] = Field(alias="recentActivities")

    model_config = {"populate_by_name": True}


class CrmWhatsAppIntentRequest(BaseModel):
    message_text: str | None = Field(default=None, alias="messageText", max_length=500)

    model_config = {"populate_by_name": True}


class CrmWhatsAppIntentResponse(BaseModel):
    lead_id: str = Field(alias="leadId")
    whatsapp_url: str = Field(alias="whatsappUrl")
    message_text: str = Field(alias="messageText")
    whatsapp_click_count: int = Field(alias="whatsappClickCount")
    stage_unchanged_notice: str = Field(alias="stageUnchangedNotice")

    model_config = {"populate_by_name": True}


class CrmOverviewResponse(BaseModel):
    contacts: list[CrmContactRead]
    leads: list[CrmLeadRead]
    funnel_counts: dict[str, int] = Field(alias="funnelCounts")
    internal_chat_enabled: bool = Field(default=False, alias="internalChatEnabled")

    model_config = {"populate_by_name": True}


class StoreEventCreateRequest(BaseModel):
    organization_id: str | None = Field(default=None, alias="organizationId")
    branch_id: str | None = Field(default=None, alias="branchId")
    seller_user_id: str | None = Field(default=None, alias="sellerUserId")
    event_type: Literal["store_view", "branch_map_click", "whatsapp_click", "share"] = Field(
        alias="eventType"
    )
    source_channel: str = Field(default="web", alias="sourceChannel", max_length=40)
    country_code: Literal["BR", "PY"] | None = Field(default=None, alias="countryCode")

    model_config = {"populate_by_name": True}


class StoreEventRead(BaseModel):
    id: str
    event_type: str = Field(alias="eventType")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}
