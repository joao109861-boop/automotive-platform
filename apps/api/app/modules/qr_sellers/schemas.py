"""Schemas Pydantic (OpenAPI camelCase) para QR Code, Compartilhamento e Equipe Comercial."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.modules.marketplace.schemas import (
    ListingDetailRead,
    ListingSummaryRead,
    PublicListingMediaRead,
)

ShareSource = Literal[
    "qr_vehicle",
    "dealer_share",
    "seller_share",
    "whatsapp",
    "social",
    "internal_search",
    "direct",
    "campaign",
]
QrType = Literal["vehicle_windshield", "sheet_a4", "sheet_a5", "label_100x100", "standalone"]
SellerStatus = Literal["active", "inactive"]
AvailabilityStatus = Literal["available", "busy", "unavailable"]
InvitationStatus = Literal["not_invited", "invited", "linked"]
TrackEventType = Literal[
    "view",
    "share",
    "whatsapp_click",
    "favorite",
    "compare",
    "financing_simulation",
]
QualificationRule = Literal[
    "whatsapp_intent_confirmed",
    "formal_offer_submitted",
    "manual_seller_qualification",
    "test_drive_scheduled",
]


class StoreSellerPublicRead(BaseModel):
    id: str
    display_name: str = Field(alias="displayName")
    job_title: str = Field(alias="jobTitle")
    profile_photo_url: str | None = Field(alias="profilePhotoUrl")
    availability_status: AvailabilityStatus = Field(alias="availabilityStatus")
    status: SellerStatus

    model_config = {"populate_by_name": True}


class StoreSellerRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    branch_id: str | None = Field(alias="branchId")
    branch_name: str | None = Field(alias="branchName")
    user_id: str | None = Field(alias="userId")
    full_name: str = Field(alias="fullName")
    display_name: str = Field(alias="displayName")
    email: str | None
    phone_country_code: str = Field(alias="phoneCountryCode")
    phone_e164: str | None = Field(alias="phoneE164")
    whatsapp_e164: str | None = Field(alias="whatsappE164")
    profile_photo_url: str | None = Field(alias="profilePhotoUrl")
    job_title: str = Field(alias="jobTitle")
    manager_seller_id: str | None = Field(alias="managerSellerId")
    org_role_id: str | None = Field(alias="orgRoleId")
    org_role_name: str | None = Field(alias="orgRoleName")
    permissions: list[str]
    invitation_status: InvitationStatus = Field(alias="invitationStatus")
    invitation_token: str | None = Field(default=None, alias="invitationToken")
    status: SellerStatus
    availability_status: AvailabilityStatus = Field(alias="availabilityStatus")
    hired_at: str | None = Field(alias="hiredAt")
    terminated_at: str | None = Field(alias="terminatedAt")
    assigned_listings_count: int = Field(default=0, alias="assignedListingsCount")
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class StoreBranchSettingsRead(BaseModel):
    id: str
    name: str
    city: str
    country_code: str = Field(alias="countryCode")
    commercial_whatsapp: str | None = Field(alias="commercialWhatsapp")
    status: str
    is_headquarters: bool = Field(alias="isHeadquarters")

    model_config = {"populate_by_name": True}


class OrgCommercialSettingsRead(BaseModel):
    organization_id: str = Field(alias="organizationId")
    organization_name: str = Field(alias="organizationName")
    commercial_whatsapp: str | None = Field(alias="commercialWhatsapp")
    default_seller_id: str | None = Field(alias="defaultSellerId")
    logo_url: str | None = Field(alias="logoUrl")
    seller_quota_limit: int | None = Field(alias="sellerQuotaLimit")
    seller_quota_mode: str = Field(alias="sellerQuotaMode")
    active_sellers_count: int = Field(alias="activeSellersCount")
    branches: list[StoreBranchSettingsRead]

    model_config = {"populate_by_name": True}


class OrgSellersOverviewResponse(BaseModel):
    settings: OrgCommercialSettingsRead
    sellers: list[StoreSellerRead]

    model_config = {"populate_by_name": True}


class StoreSellerCreateRequest(BaseModel):
    full_name: str = Field(alias="fullName", min_length=2, max_length=120)
    display_name: str | None = Field(default=None, alias="displayName", max_length=80)
    email: str | None = Field(default=None, max_length=160)
    phone_country_code: str = Field(default="+55", alias="phoneCountryCode", max_length=8)
    phone: str | None = Field(default=None, max_length=32)
    whatsapp: str | None = Field(default=None, max_length=32)
    profile_photo_url: str | None = Field(default=None, alias="profilePhotoUrl", max_length=500)
    branch_id: str | None = Field(default=None, alias="branchId")
    job_title: str = Field(default="Consultor Comercial", alias="jobTitle", max_length=80)
    manager_seller_id: str | None = Field(default=None, alias="managerSellerId")
    org_role_id: str | None = Field(default=None, alias="orgRoleId")
    permissions: list[str] = Field(default_factory=list)
    hired_at: str | None = Field(default=None, alias="hiredAt")
    availability_status: AvailabilityStatus = Field(
        default="available", alias="availabilityStatus"
    )

    model_config = {"populate_by_name": True}


class StoreSellerUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, alias="fullName", min_length=2, max_length=120)
    display_name: str | None = Field(default=None, alias="displayName", max_length=80)
    email: str | None = Field(default=None, max_length=160)
    phone_country_code: str | None = Field(default=None, alias="phoneCountryCode", max_length=8)
    phone: str | None = Field(default=None, max_length=32)
    whatsapp: str | None = Field(default=None, max_length=32)
    profile_photo_url: str | None = Field(default=None, alias="profilePhotoUrl", max_length=500)
    branch_id: str | None = Field(default=None, alias="branchId")
    job_title: str | None = Field(default=None, alias="jobTitle", max_length=80)
    manager_seller_id: str | None = Field(default=None, alias="managerSellerId")
    org_role_id: str | None = Field(default=None, alias="orgRoleId")
    permissions: list[str] | None = None
    hired_at: str | None = Field(default=None, alias="hiredAt")
    terminated_at: str | None = Field(default=None, alias="terminatedAt")
    status: SellerStatus | None = None
    availability_status: AvailabilityStatus | None = Field(
        default=None, alias="availabilityStatus"
    )

    model_config = {"populate_by_name": True}


class SellerInviteResponse(BaseModel):
    seller: StoreSellerRead
    linked_immediately: bool = Field(alias="linkedImmediately")
    sandbox_notice: str = Field(alias="sandboxNotice")

    model_config = {"populate_by_name": True}


class SellerTransferVehiclesRequest(BaseModel):
    target_seller_id: str = Field(alias="targetSellerId", min_length=1)
    listing_ids: list[str] | None = Field(default=None, alias="listingIds")
    reason: str = Field(default="Redistribuição de carteira comercial", max_length=240)

    model_config = {"populate_by_name": True}


class SellerTransferVehiclesResponse(BaseModel):
    transferred_count: int = Field(alias="transferredCount")
    transferred_listing_ids: list[str] = Field(alias="transferredListingIds")
    from_seller_id: str = Field(alias="fromSellerId")
    to_seller_id: str = Field(alias="toSellerId")
    public_urls_preserved: bool = Field(default=True, alias="publicUrlsPreserved")

    model_config = {"populate_by_name": True}


class SellerAssignmentHistoryRead(BaseModel):
    id: str
    listing_id: str = Field(alias="listingId")
    listing_title: str = Field(alias="listingTitle")
    public_id: str | None = Field(alias="publicId")
    previous_seller_id: str | None = Field(alias="previousSellerId")
    previous_seller_name: str | None = Field(alias="previousSellerName")
    new_seller_id: str | None = Field(alias="newSellerId")
    new_seller_name: str | None = Field(alias="newSellerName")
    change_reason: str | None = Field(alias="changeReason")
    assigned_at: str = Field(alias="assignedAt")

    model_config = {"populate_by_name": True}


class SellerActivityResponse(BaseModel):
    seller: StoreSellerRead
    assigned_listings: list[ListingSummaryRead] = Field(alias="assignedListings")
    assignment_history: list[SellerAssignmentHistoryRead] = Field(alias="assignmentHistory")

    model_config = {"populate_by_name": True}


class OrgCommercialSettingsUpdateRequest(BaseModel):
    commercial_whatsapp: str | None = Field(
        default=None, alias="commercialWhatsapp", max_length=32
    )
    default_seller_id: str | None = Field(default=None, alias="defaultSellerId")
    logo_url: str | None = Field(default=None, alias="logoUrl", max_length=500)
    branch_whatsapps: dict[str, str | None] | None = Field(default=None, alias="branchWhatsapps")

    model_config = {"populate_by_name": True}


class ShareLinkRead(BaseModel):
    id: str
    listing_id: str = Field(alias="listingId")
    public_token: str = Field(alias="publicToken")
    source: ShareSource
    seller_id: str | None = Field(alias="sellerId")
    relative_url: str = Field(alias="relativeUrl")
    status: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ShareLinkCreateRequest(BaseModel):
    source: ShareSource = "dealer_share"
    seller_id: str | None = Field(default=None, alias="sellerId")

    model_config = {"populate_by_name": True}


class SheetDataRead(BaseModel):
    listing_id: str = Field(alias="listingId")
    public_id: str = Field(alias="publicId")
    public_path: str = Field(alias="publicPath")
    qr_target_path: str = Field(alias="qrTargetPath")
    title: str
    make_name: str | None = Field(alias="makeName")
    model_name: str | None = Field(alias="modelName")
    trim_name: str | None = Field(alias="trimName")
    manufacture_year: int | None = Field(alias="manufactureYear")
    model_year: int = Field(alias="modelYear")
    odometer_km: int | None = Field(alias="odometerKm")
    fuel_type: str | None = Field(alias="fuelType")
    transmission_type: str | None = Field(alias="transmissionType")
    power_hp: int | None = Field(alias="powerHp")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: str = Field(alias="currencyCode")
    stock_code: str | None = Field(alias="stockCode")
    organization_name: str | None = Field(alias="organizationName")
    organization_logo_url: str | None = Field(alias="organizationLogoUrl")
    branch_name: str | None = Field(alias="branchName")
    responsible_seller_name: str | None = Field(alias="responsibleSellerName")
    responsible_seller_phone: str | None = Field(alias="responsibleSellerPhone")
    cover_image_url: str | None = Field(alias="coverImageUrl")
    sheet_generated_at: str | None = Field(alias="sheetGeneratedAt")
    sheet_generated_count: int = Field(alias="sheetGeneratedCount")
    call_to_action_pt: str = Field(alias="callToActionPt")
    call_to_action_es: str = Field(alias="callToActionEs")

    model_config = {"populate_by_name": True}


class ListingShareKitResponse(BaseModel):
    listing_id: str = Field(alias="listingId")
    public_id: str = Field(alias="publicId")
    public_path: str = Field(alias="publicPath")
    qr_target_path: str = Field(alias="qrTargetPath")
    qr_code_id: str = Field(alias="qrCodeId")
    share_links: list[ShareLinkRead] = Field(alias="shareLinks")
    responsible_seller: StoreSellerPublicRead | None = Field(alias="responsibleSeller")
    backup_seller: StoreSellerPublicRead | None = Field(alias="backupSeller")
    sheet_data: SheetDataRead = Field(alias="sheetData")

    model_config = {"populate_by_name": True}


class ListingCommercialUpdateRequest(BaseModel):
    amount_minor: int | None = Field(default=None, alias="amountMinor", gt=0)
    description: str | None = Field(default=None, min_length=10, max_length=2000)
    odometer_km: int | None = Field(default=None, alias="odometerKm", ge=0)
    branch_id: str | None = Field(default=None, alias="branchId")
    responsible_seller_id: str | None = Field(default=None, alias="responsibleSellerId")
    backup_seller_id: str | None = Field(default=None, alias="backupSellerId")
    stock_code: str | None = Field(default=None, alias="stockCode", max_length=60)
    status: Literal["published", "reserved", "sold", "paused", "expired", "removed"] | None = None
    change_reason: str | None = Field(default=None, alias="changeReason", max_length=240)

    model_config = {"populate_by_name": True}


class SheetGeneratedMarkRequest(BaseModel):
    format_code: QrType = Field(default="sheet_a4", alias="formatCode")

    model_config = {"populate_by_name": True}


class BatchSheetsRequest(BaseModel):
    listing_ids: list[str] = Field(alias="listingIds", min_length=1, max_length=100)
    format_code: QrType = Field(default="sheet_a4", alias="formatCode")

    model_config = {"populate_by_name": True}


class BatchSheetsResponse(BaseModel):
    items: list[SheetDataRead]
    administrative_notice: str = Field(alias="administrativeNotice")

    model_config = {"populate_by_name": True}


class PublicStoreCardRead(BaseModel):
    organization_id: str | None = Field(alias="organizationId")
    name: str | None
    logo_url: str | None = Field(alias="logoUrl")
    branch_name: str | None = Field(alias="branchName")
    city: str
    region_label: str = Field(alias="regionLabel")
    country_code: str = Field(alias="countryCode")
    physical_store_verified: bool = Field(alias="physicalStoreVerified")

    model_config = {"populate_by_name": True}


class PublicListingResolveResponse(BaseModel):
    available: bool
    availability_state: str = Field(alias="availabilityState")
    unavailable_message: str | None = Field(alias="unavailableMessage")
    public_id: str = Field(alias="publicId")
    listing_id: str = Field(alias="listingId")
    title: str
    model_year: int = Field(alias="modelYear")
    cover_image_url: str | None = Field(alias="coverImageUrl")
    media: list[PublicListingMediaRead] = Field(default_factory=list)
    detail: ListingDetailRead | None = None
    store_info: PublicStoreCardRead = Field(alias="storeInfo")
    responsible_seller: StoreSellerPublicRead | None = Field(
        default=None, alias="responsibleSeller"
    )
    similar_store_listings: list[ListingSummaryRead] = Field(
        default_factory=list, alias="similarStoreListings"
    )

    model_config = {"populate_by_name": True}


class WhatsAppContactRequest(BaseModel):
    source: ShareSource = "direct"
    share_token: str | None = Field(default=None, alias="shareToken", max_length=64)
    anonymous_session_id: str | None = Field(
        default=None, alias="anonymousSessionId", max_length=120
    )
    locale: Literal["pt-BR", "es-PY"] = "pt-BR"
    public_base_url: str | None = Field(default=None, alias="publicBaseUrl", max_length=300)

    model_config = {"populate_by_name": True}


class WhatsAppContactResponse(BaseModel):
    available: bool
    listing_id: str = Field(alias="listingId")
    public_id: str | None = Field(alias="publicId")
    fallback_level: Literal[
        "responsible_seller",
        "backup_seller",
        "store_default_seller",
        "branch_whatsapp",
        "store_whatsapp",
        "private_owner",
        "unavailable",
    ] = Field(alias="fallbackLevel")
    recipient_display_name: str | None = Field(alias="recipientDisplayName")
    recipient_role_label: str | None = Field(alias="recipientRoleLabel")
    seller_id_attributed: str | None = Field(alias="sellerIdAttributed")
    prefilled_message: str = Field(alias="prefilledMessage")
    whatsapp_url: str | None = Field(alias="whatsappUrl")
    unavailable_reason: str | None = Field(default=None, alias="unavailableReason")
    admin_alert_created: bool = Field(default=False, alias="adminAlertCreated")
    contact_intent_only: bool = Field(default=True, alias="contactIntentOnly")

    model_config = {"populate_by_name": True}


class WhatsAppTemplateRead(BaseModel):
    template_key: str = Field(alias="templateKey")
    locale: Literal["pt-BR", "es-PY"]
    body_template: str = Field(alias="bodyTemplate")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class WhatsAppTemplateUpsertRequest(BaseModel):
    locale: Literal["pt-BR", "es-PY"] = "pt-BR"
    body_template: str = Field(alias="bodyTemplate", min_length=10, max_length=1500)

    model_config = {"populate_by_name": True}


class QrEventTrackRequest(BaseModel):
    listing_id: str | None = Field(default=None, alias="listingId")
    public_id: str | None = Field(default=None, alias="publicId")
    event_type: TrackEventType = Field(alias="eventType")
    source: ShareSource = "direct"
    share_token: str | None = Field(default=None, alias="shareToken", max_length=64)
    anonymous_session_id: str | None = Field(
        default=None, alias="anonymousSessionId", max_length=120
    )
    country_code: str | None = Field(default=None, alias="countryCode", max_length=4)
    metadata: dict[str, str | int | float | bool | None] = Field(default_factory=dict)

    model_config = {"populate_by_name": True}


class QrEventTrackResponse(BaseModel):
    recorded: bool
    deduplicated: bool
    bot_filtered: bool = Field(alias="botFiltered")
    rate_limited: bool = Field(alias="rateLimited")
    event_id: str | None = Field(alias="eventId")
    seller_id_attributed: str | None = Field(alias="sellerIdAttributed")

    model_config = {"populate_by_name": True}


class QrLeadQualifyRequest(BaseModel):
    listing_id: str = Field(alias="listingId", min_length=1)
    qualification_rule: QualificationRule = Field(alias="qualificationRule")
    source: ShareSource = "direct"
    contact_name: str = Field(alias="contactName", min_length=2, max_length=120)
    phone_e164: str | None = Field(default=None, alias="phoneE164", max_length=32)
    notes: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


class QrLeadQualifyResponse(BaseModel):
    lead_id: str = Field(alias="leadId")
    listing_id: str = Field(alias="listingId")
    seller_id: str | None = Field(alias="sellerId")
    source: str
    qualification_rule: str = Field(alias="qualificationRule")
    status: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ListingQrMetricsRead(BaseModel):
    listing_id: str = Field(alias="listingId")
    public_id: str | None = Field(alias="publicId")
    title: str
    status: str
    total_views: int = Field(alias="totalViews")
    qr_views: int = Field(alias="qrViews")
    distinct_qr_sessions: int = Field(alias="distinctQrSessions")
    shared_link_views: int = Field(alias="sharedLinkViews")
    shares_count: int = Field(alias="sharesCount")
    whatsapp_clicks: int = Field(alias="whatsappClicks")
    view_to_contact_rate_pct: float = Field(alias="viewToContactRatePct")
    qualified_leads_count: int = Field(alias="qualifiedLeadsCount")
    favorites_count: int = Field(alias="favoritesCount")
    comparisons_count: int = Field(alias="comparisonsCount")
    financing_simulations_count: int = Field(alias="financingSimulationsCount")
    days_in_stock: int | None = Field(alias="daysInStock")
    days_publish_to_sale: int | None = Field(alias="daysPublishToSale")
    hours_first_interest_to_sale: float | None = Field(alias="hoursFirstInterestToSale")
    breakdown_by_source: dict[str, int] = Field(alias="breakdownBySource")

    model_config = {"populate_by_name": True}


class SellerPerformanceMetricsRead(BaseModel):
    seller_id: str = Field(alias="sellerId")
    display_name: str = Field(alias="displayName")
    status: SellerStatus
    branch_name: str | None = Field(alias="branchName")
    active_listings_count: int = Field(alias="activeListingsCount")
    sold_count: int = Field(alias="soldCount")
    total_sales_amount_minor: int = Field(alias="totalSalesAmountMinor")
    average_ticket_minor: int | None = Field(alias="averageTicketMinor")
    currency_code: str = Field(alias="currencyCode")
    total_views: int = Field(alias="totalViews")
    qr_views: int = Field(alias="qrViews")
    contact_intents_count: int = Field(alias="contactIntentsCount")
    assigned_leads_count: int = Field(alias="assignedLeadsCount")
    converted_leads_count: int = Field(alias="convertedLeadsCount")
    commercial_conversion_rate_pct: float = Field(alias="commercialConversionRatePct")
    avg_days_in_stock: float | None = Field(alias="avgDaysInStock")
    avg_first_response_minutes: float | None = Field(alias="avgFirstResponseMinutes")

    model_config = {"populate_by_name": True}


class StoreListingMetricRow(BaseModel):
    listing_id: str = Field(alias="listingId")
    public_id: str | None = Field(alias="publicId")
    title: str
    responsible_seller_name: str | None = Field(alias="responsibleSellerName")
    branch_name: str | None = Field(alias="branchName")
    qr_views: int = Field(alias="qrViews")
    digital_views: int = Field(alias="digitalViews")
    whatsapp_clicks: int = Field(alias="whatsappClicks")
    conversion_rate_pct: float = Field(alias="conversionRatePct")
    days_in_stock: int | None = Field(alias="daysInStock")

    model_config = {"populate_by_name": True}


class StoreHourlyBucketRead(BaseModel):
    hour_utc: int = Field(alias="hourUtc")
    qr_views: int = Field(alias="qrViews")
    digital_views: int = Field(alias="digitalViews")

    model_config = {"populate_by_name": True}


class StoreSourceConversionRead(BaseModel):
    source: str
    views: int
    whatsapp_clicks: int = Field(alias="whatsappClicks")
    qualified_leads: int = Field(alias="qualifiedLeads")
    conversion_rate_pct: float = Field(alias="conversionRatePct")

    model_config = {"populate_by_name": True}


class StoreBranchMetricsRead(BaseModel):
    branch_id: str | None = Field(alias="branchId")
    branch_name: str = Field(alias="branchName")
    active_listings: int = Field(alias="activeListings")
    qr_views: int = Field(alias="qrViews")
    whatsapp_clicks: int = Field(alias="whatsappClicks")
    sold_count: int = Field(alias="soldCount")

    model_config = {"populate_by_name": True}


class StoreQrMetricsDashboardResponse(BaseModel):
    organization_id: str = Field(alias="organizationId")
    total_qr_views: int = Field(alias="totalQrViews")
    estimated_distinct_qr_sessions: int = Field(alias="estimatedDistinctQrSessions")
    total_digital_views: int = Field(alias="totalDigitalViews")
    qr_physical_disclaimer: str = Field(alias="qrPhysicalDisclaimer")
    most_consulted_qr: list[StoreListingMetricRow] = Field(alias="mostConsultedQr")
    least_consulted_qr: list[StoreListingMetricRow] = Field(alias="leastConsultedQr")
    high_interest_low_conversion: list[StoreListingMetricRow] = Field(
        alias="highInterestLowConversion"
    )
    low_interest_in_stock: list[StoreListingMetricRow] = Field(alias="lowInterestInStock")
    seller_performance: list[SellerPerformanceMetricsRead] = Field(alias="sellerPerformance")
    branch_performance: list[StoreBranchMetricsRead] = Field(alias="branchPerformance")
    hourly_qr_distribution: list[StoreHourlyBucketRead] = Field(alias="hourlyQrDistribution")
    conversion_by_source: list[StoreSourceConversionRead] = Field(alias="conversionBySource")
    interest_vs_aging_summary: list[StoreListingMetricRow] = Field(alias="interestVsAgingSummary")

    model_config = {"populate_by_name": True}


class AiCommercialOpportunityRead(BaseModel):
    id: str
    listing_id: str | None = Field(alias="listingId")
    category: str
    title: str
    recommendation_body: str = Field(alias="recommendationBody")
    evidence_metrics: dict[str, str | int | float | None] = Field(alias="evidenceMetrics")
    requires_human_approval: bool = Field(default=True, alias="requiresHumanApproval")
    status: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class AiCommercialOpportunityScanResponse(BaseModel):
    organization_id: str = Field(alias="organizationId")
    idempotent_replay: bool = Field(alias="idempotentReplay")
    date_key: str = Field(alias="dateKey")
    recommendations: list[AiCommercialOpportunityRead]
    disclaimer: str

    model_config = {"populate_by_name": True}
