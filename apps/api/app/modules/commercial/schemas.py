"""Schemas Pydantic (OpenAPI camelCase) para Comercialização (Etapa 07)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.modules.marketplace.schemas import CountryCode, CurrencyCode, ListingSummaryRead

CheckoutTargetType = Literal["subscription", "publication_order", "credit_topup"]
OfferStatus = Literal["received", "viewed", "archived"]
ExchangeProposalStatus = Literal["received", "viewed", "archived"]


class SandboxModuleRead(BaseModel):
    key: str
    name: str
    description: str


class SandboxPlanRead(BaseModel):
    code: str
    name: str
    target_profile_type: str = Field(alias="targetProfileType")
    billing_cycle: str = Field(alias="billingCycle")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    unlimited_listings: bool = Field(alias="unlimitedListings")
    ai_credits_monthly_allowance: int = Field(alias="aiCreditsMonthlyAllowance")
    pricing_status: str = Field(alias="pricingStatus")
    is_sandbox: bool = Field(alias="isSandbox")
    modules: list[str]

    model_config = {"populate_by_name": True}


class SandboxTopupRead(BaseModel):
    code: str
    name: str
    credits: int
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    is_sandbox: bool = Field(default=True, alias="isSandbox")

    model_config = {"populate_by_name": True}


class SandboxPackagePricingRead(BaseModel):
    code: str
    name_pt: str = Field(alias="namePt")
    name_es: str = Field(alias="nameEs")
    seller_scope: str = Field(alias="sellerScope")
    duration_days: int = Field(alias="durationDays")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    is_sandbox: bool = Field(alias="isSandbox")

    model_config = {"populate_by_name": True}


class CommercialCatalogRead(BaseModel):
    plans: list[SandboxPlanRead]
    modules: list[SandboxModuleRead]
    packages: list[SandboxPackagePricingRead]
    topups: list[SandboxTopupRead]
    pricing_notice: str = Field(alias="pricingNotice")
    payments_test_mode: bool = Field(alias="paymentsTestMode")

    model_config = {"populate_by_name": True}


class SubscriptionRead(BaseModel):
    id: str
    plan_code: str = Field(alias="planCode")
    plan_name: str = Field(alias="planName")
    organization_id: str | None = Field(alias="organizationId")
    status: str
    unlimited_listings: bool = Field(alias="unlimitedListings")
    ai_credits_monthly_allowance: int = Field(alias="aiCreditsMonthlyAllowance")
    starts_at: str = Field(alias="startsAt")
    expires_at: str = Field(alias="expiresAt")
    is_sandbox: bool = Field(alias="isSandbox")

    model_config = {"populate_by_name": True}


class PublicationOrderRead(BaseModel):
    id: str
    package_code: str = Field(alias="packageCode")
    listing_id: str | None = Field(alias="listingId")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    status: str
    paid_at: str | None = Field(alias="paidAt")
    published_at: str | None = Field(alias="publishedAt")
    expires_at: str | None = Field(alias="expiresAt")
    clock_started: bool = Field(alias="clockStarted")

    model_config = {"populate_by_name": True}


class SandboxCheckoutRequest(BaseModel):
    target_type: CheckoutTargetType = Field(alias="targetType")
    code: str = Field(min_length=1)
    organization_id: str | None = Field(default=None, alias="organizationId")
    idempotency_key: str = Field(alias="idempotencyKey", min_length=4, max_length=120)
    auto_confirm_sandbox: bool = Field(default=True, alias="autoConfirmSandbox")

    model_config = {"populate_by_name": True}


class SandboxWebhookPayload(BaseModel):
    provider_event_id: str = Field(alias="providerEventId", min_length=4, max_length=120)
    event_type: Literal["payment.succeeded", "payment.failed"] = Field(alias="eventType")
    attempt_id: str = Field(alias="attemptId", min_length=1)

    model_config = {"populate_by_name": True}


class SandboxWebhookResponse(BaseModel):
    event_id: str = Field(alias="eventId")
    duplicate: bool
    applied: bool
    attempt_status: str = Field(alias="attemptStatus")

    model_config = {"populate_by_name": True}


class SandboxCheckoutResponse(BaseModel):
    attempt_id: str = Field(alias="attemptId")
    target_type: CheckoutTargetType = Field(alias="targetType")
    target_id: str = Field(alias="targetId")
    status: str
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    webhook_result: SandboxWebhookResponse | None = Field(default=None, alias="webhookResult")

    model_config = {"populate_by_name": True}


class PrivateOfferThresholdUpdateRequest(BaseModel):
    offers_enabled: bool = Field(default=True, alias="offersEnabled")
    min_interesting_amount_minor: int | None = Field(
        default=None, alias="minInterestingAmountMinor", gt=0
    )
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")

    model_config = {"populate_by_name": True}


class PrivateOfferThresholdRead(BaseModel):
    listing_id: str = Field(alias="listingId")
    offers_enabled: bool = Field(alias="offersEnabled")
    min_interesting_amount_minor: int | None = Field(alias="minInterestingAmountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class OfferCreateRequest(BaseModel):
    listing_id: str = Field(alias="listingId", min_length=1)
    amount_minor: int = Field(alias="amountMinor", gt=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    message: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


class OfferBuyerRead(BaseModel):
    """Visão do comprador: NUNCA expõe limiar privado do vendedor nem metPrivateThreshold."""

    id: str
    listing_id: str = Field(alias="listingId")
    listing_title: str = Field(alias="listingTitle")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    message: str | None
    status: OfferStatus
    created_at: str = Field(alias="createdAt")
    negotiation_rule_notice: str = Field(alias="negotiationRuleNotice")

    model_config = {"populate_by_name": True}


class OfferSellerRead(BaseModel):
    id: str
    listing_id: str = Field(alias="listingId")
    listing_title: str = Field(alias="listingTitle")
    buyer_display_name: str = Field(alias="buyerDisplayName")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    listing_asking_minor: int = Field(alias="listingAskingMinor")
    message: str | None
    status: OfferStatus
    met_private_threshold: bool = Field(alias="metPrivateThreshold")
    viewed_at: str | None = Field(alias="viewedAt")
    archived_at: str | None = Field(alias="archivedAt")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class OfferMetricsRead(BaseModel):
    total_count: int = Field(alias="totalCount")
    average_amount_minor: int | None = Field(alias="averageAmountMinor")
    max_amount_minor: int | None = Field(alias="maxAmountMinor")
    archived_count: int = Field(alias="archivedCount")
    threshold_met_count: int = Field(alias="thresholdMetCount")

    model_config = {"populate_by_name": True}


class OfferSellerListResponse(BaseModel):
    items: list[OfferSellerRead]
    metrics: OfferMetricsRead


class OfferStatusUpdateRequest(BaseModel):
    status: Literal["viewed", "archived"]


class ExchangePreferenceUpsertRequest(BaseModel):
    accepts_exchange: bool = Field(alias="acceptsExchange")
    accepted_makes: list[str] = Field(default_factory=list, alias="acceptedMakes")
    min_model_year: int | None = Field(default=None, alias="minModelYear", ge=1950, le=2029)
    max_odometer_km: int | None = Field(default=None, alias="maxOdometerKm", ge=0, le=2_000_000)
    max_value_minor: int | None = Field(default=None, alias="maxValueMinor", gt=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    accepts_higher_value: bool = Field(default=False, alias="acceptsHigherValue")
    accepts_any_for_evaluation: bool = Field(default=False, alias="acceptsAnyForEvaluation")
    notes: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


class ExchangePreferenceRead(BaseModel):
    listing_id: str = Field(alias="listingId")
    accepts_exchange: bool = Field(alias="acceptsExchange")
    accepted_makes: list[str] = Field(alias="acceptedMakes")
    min_model_year: int | None = Field(alias="minModelYear")
    max_odometer_km: int | None = Field(alias="maxOdometerKm")
    max_value_minor: int | None = Field(alias="maxValueMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    accepts_higher_value: bool = Field(alias="acceptsHigherValue")
    accepts_any_for_evaluation: bool = Field(alias="acceptsAnyForEvaluation")
    notes: str | None
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class ExchangeProposalCreateRequest(BaseModel):
    target_listing_id: str = Field(alias="targetListingId", min_length=1)
    offered_vehicle_id: str | None = Field(default=None, alias="offeredVehicleId")
    offered_listing_id: str | None = Field(default=None, alias="offeredListingId")
    offered_summary: str = Field(alias="offeredSummary", min_length=5, max_length=500)
    estimated_value_minor: int | None = Field(default=None, alias="estimatedValueMinor", gt=0)
    cash_difference_minor: int | None = Field(default=None, alias="cashDifferenceMinor")
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    is_b2b: bool = Field(default=False, alias="isB2b")

    model_config = {"populate_by_name": True}


class ExchangeProposalRead(BaseModel):
    id: str
    target_listing_id: str = Field(alias="targetListingId")
    target_listing_title: str = Field(alias="targetListingTitle")
    proposer_user_id: str = Field(alias="proposerUserId")
    proposer_organization_id: str | None = Field(alias="proposerOrganizationId")
    offered_vehicle_id: str | None = Field(alias="offeredVehicleId")
    offered_listing_id: str | None = Field(alias="offeredListingId")
    offered_summary: str = Field(alias="offeredSummary")
    estimated_value_minor: int | None = Field(alias="estimatedValueMinor")
    cash_difference_minor: int | None = Field(alias="cashDifferenceMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    is_b2b: bool = Field(alias="isB2b")
    status: ExchangeProposalStatus
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ExchangeProposalStatusUpdateRequest(BaseModel):
    status: Literal["viewed", "archived"]


class DealerB2bVisibilityRequest(BaseModel):
    enabled_for_b2b: bool = Field(alias="enabledForB2b")
    wholesale_notes: str | None = Field(default=None, alias="wholesaleNotes", max_length=400)

    model_config = {"populate_by_name": True}


class DealerB2bInventoryItemRead(BaseModel):
    listing_id: str = Field(alias="listingId")
    organization_id: str = Field(alias="organizationId")
    organization_name: str = Field(alias="organizationName")
    title: str
    country_code: CountryCode = Field(alias="countryCode")
    city: str
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    enabled_for_b2b: bool = Field(alias="enabledForB2b")
    wholesale_notes: str | None = Field(alias="wholesaleNotes")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class ConversationCreateRequest(BaseModel):
    listing_id: str = Field(alias="listingId", min_length=1)
    initial_message: str | None = Field(default=None, alias="initialMessage", max_length=1000)

    model_config = {"populate_by_name": True}


class ConversationRead(BaseModel):
    id: str
    listing_id: str = Field(alias="listingId")
    listing_title: str = Field(alias="listingTitle")
    buyer_user_id: str = Field(alias="buyerUserId")
    seller_user_id: str = Field(alias="sellerUserId")
    subject: str
    status: str
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class MessageCreateRequest(BaseModel):
    body: str = Field(min_length=1, max_length=1200)
    attachment_url: str | None = Field(default=None, alias="attachmentUrl", max_length=500)

    model_config = {"populate_by_name": True}


class MessageRead(BaseModel):
    id: str
    conversation_id: str = Field(alias="conversationId")
    sender_user_id: str = Field(alias="senderUserId")
    body: str
    attachment_url: str | None = Field(alias="attachmentUrl")
    is_flagged_abuse: bool = Field(alias="isFlaggedAbuse")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ConversationReportRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=400)


class WhatsAppClickResponse(BaseModel):
    listing_id: str = Field(alias="listingId")
    whatsapp_url: str = Field(alias="whatsappUrl")
    logged: bool

    model_config = {"populate_by_name": True}


class NotificationRead(BaseModel):
    id: str
    category: str
    title: str
    body: str
    entity_type: str = Field(alias="entityType")
    entity_id: str = Field(alias="entityId")
    is_read: bool = Field(alias="isRead")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class CommercialSummaryRead(BaseModel):
    subscriptions: list[SubscriptionRead]
    publication_orders: list[PublicationOrderRead] = Field(alias="publicationOrders")
    available_credits: int = Field(alias="availableCredits")
    reserved_credits: int = Field(alias="reservedCredits")
    notifications: list[NotificationRead]

    model_config = {"populate_by_name": True}


class DealerBranchPublicRead(BaseModel):
    id: str
    name: str
    country_code: str = Field(alias="countryCode")
    city: str
    is_headquarters: bool = Field(alias="isHeadquarters")
    latitude: float | None = None
    longitude: float | None = None
    formatted_address: str | None = Field(default=None, alias="formattedAddress")
    pin_confirmed: bool = Field(default=False, alias="pinConfirmed")
    physical_store_verified: bool = Field(default=False, alias="physicalStoreVerified")
    opening_hours: dict[str, list[list[str]]] | None = Field(default=None, alias="openingHours")
    distance_km: float | None = Field(default=None, alias="distanceKm")

    model_config = {"populate_by_name": True}


class DealerReviewPublicRead(BaseModel):
    id: str
    rating: int
    comment: str
    reviewer_name: str = Field(alias="reviewerName")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class DealerContactsRead(BaseModel):
    organization_id: str = Field(alias="organizationId")
    branch_id: str | None = Field(default=None, alias="branchId")
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp")
    commercial_phone: str | None = Field(default=None, alias="commercialPhone")
    commercial_email: str | None = Field(default=None, alias="commercialEmail")

    model_config = {"populate_by_name": True}


class DealerStorefrontRead(BaseModel):
    organization_id: str = Field(alias="organizationId")
    slug: str | None = None
    name: str
    org_type: str = Field(alias="orgType")
    country_code: str = Field(alias="countryCode")
    state_code: str | None = Field(default=None, alias="stateCode")
    city: str | None = None
    verification_status: str = Field(alias="verificationStatus")
    verified_badge_visible: bool = Field(alias="verifiedBadgeVisible")
    commercial_address: str | None = Field(alias="commercialAddress")
    trade_description: str | None = Field(default=None, alias="tradeDescription")
    opening_hours: dict[str, list[list[str]]] | None = Field(default=None, alias="openingHours")
    logo_url: str | None = Field(default=None, alias="logoUrl")
    banner_url: str | None = Field(default=None, alias="bannerUrl")
    review_average: float | None = Field(default=None, alias="reviewAverage")
    review_count: int = Field(default=0, alias="reviewCount")
    reviews: list[DealerReviewPublicRead] = Field(default_factory=list)
    branches: list[DealerBranchPublicRead]
    listings: list[ListingSummaryRead]

    model_config = {"populate_by_name": True}


class ProSellerContactsRead(BaseModel):
    user_id: str = Field(alias="userId")
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp")
    commercial_phone: str | None = Field(default=None, alias="commercialPhone")
    commercial_email: str | None = Field(default=None, alias="commercialEmail")

    model_config = {"populate_by_name": True}


class ProSellerPublicRead(BaseModel):
    user_id: str = Field(alias="userId")
    slug: str | None = None
    display_name: str = Field(alias="displayName")
    country_code: str = Field(alias="countryCode")
    region_label: str | None = Field(alias="regionLabel")
    specialties: list[str]
    trade_description: str | None = Field(default=None, alias="tradeDescription")
    logo_url: str | None = Field(default=None, alias="logoUrl")
    banner_url: str | None = Field(default=None, alias="bannerUrl")
    facade_url: str | None = Field(default=None, alias="facadeUrl")
    identity_verified: bool = Field(default=False, alias="identityVerified")
    has_physical_store: bool = Field(default=False, alias="hasPhysicalStore")
    review_average: float | None = Field(default=None, alias="reviewAverage")
    review_count: int = Field(default=0, alias="reviewCount")
    reviews: list[DealerReviewPublicRead] = Field(default_factory=list)
    listings: list[ListingSummaryRead]

    model_config = {"populate_by_name": True}
