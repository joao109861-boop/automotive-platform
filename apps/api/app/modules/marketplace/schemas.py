"""Schemas Pydantic (OpenAPI camelCase) para AutoMarket / Marketplace (Etapa 06)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.modules.autostudio.schemas import DamageMarkerPoint, TireCondition
from app.modules.vehicle_master.schemas import SpecificationProvenanceRead

CurrencyCode = Literal["BRL", "PYG", "USD"]
CountryCode = Literal["BR", "PY"]
ComparableItemType = Literal["listing", "catalog_configuration"]
IntentInputMode = Literal["text", "voice"]


class ListingPackageRead(BaseModel):
    id: str
    code: str
    seller_scope: str = Field(alias="sellerScope")
    name_pt: str = Field(alias="namePt")
    name_es: str = Field(alias="nameEs")
    duration_days: int = Field(alias="durationDays")
    is_sandbox: bool = Field(alias="isSandbox")
    pricing_notice: str = Field(alias="pricingNotice")

    model_config = {"populate_by_name": True}


class ListingPublishRequest(BaseModel):
    draft_id: str = Field(alias="draftId", min_length=1)
    package_code: str = Field(alias="packageCode", min_length=1)
    publication_order_id: str | None = Field(default=None, alias="publicationOrderId")
    idempotency_key: str = Field(alias="idempotencyKey", min_length=4, max_length=120)
    amount_minor: int = Field(alias="amountMinor", gt=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    country_code: CountryCode = Field(default="BR", alias="countryCode")
    region_label: str = Field(alias="regionLabel", min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=100)
    description: str = Field(min_length=10, max_length=2000)
    accepts_exchange: bool = Field(default=False, alias="acceptsExchange")
    exchange_notes: str | None = Field(default=None, alias="exchangeNotes", max_length=400)
    condition_summary: str = Field(
        default="Condição geral informada pelo anunciante no AutoStudio.",
        alias="conditionSummary",
        max_length=500,
    )
    has_service_records: bool = Field(default=False, alias="hasServiceRecords")
    declared_annual_insurance_minor: int | None = Field(
        default=None, alias="declaredAnnualInsuranceMinor", ge=0
    )
    no_damages_declared: bool | None = Field(default=None, alias="noDamagesDeclared")
    front_tires_condition: TireCondition | None = Field(default=None, alias="frontTiresCondition")
    rear_tires_condition: TireCondition | None = Field(default=None, alias="rearTiresCondition")
    branch_id: str | None = Field(default=None, alias="branchId")
    responsible_seller_id: str | None = Field(default=None, alias="responsibleSellerId")
    backup_seller_id: str | None = Field(default=None, alias="backupSellerId")
    stock_code: str | None = Field(default=None, alias="stockCode", max_length=60)
    terms_accepted: bool = Field(default=False, alias="termsAccepted")
    terms_version: str = Field(default="2026-12-v1", alias="termsVersion", max_length=40)
    report_sponsorship_enabled: bool = Field(default=False, alias="reportSponsorshipEnabled")
    report_sponsorship_max_reports: int | None = Field(
        default=None, alias="reportSponsorshipMaxReports", ge=1, le=10000
    )

    model_config = {"populate_by_name": True}


class ListingSellerBadgeRead(BaseModel):
    id: str
    display_name: str = Field(alias="displayName")
    job_title: str = Field(alias="jobTitle")
    profile_photo_url: str | None = Field(alias="profilePhotoUrl")
    availability_status: str = Field(alias="availabilityStatus")
    status: str

    model_config = {"populate_by_name": True}


class PublicListingMediaRead(BaseModel):
    id: str
    media_version_id: str = Field(alias="mediaVersionId")
    sort_order: int = Field(alias="sortOrder")
    is_cover: bool = Field(alias="isCover")
    is_virtual_environment: bool = Field(alias="isVirtualEnvironment")
    plate_anonymized: bool = Field(alias="plateAnonymized")
    capture_step_code: str | None = Field(default=None, alias="captureStepCode")
    damage_type: str | None = Field(default=None, alias="damageType")
    damage_notes: str | None = Field(default=None, alias="damageNotes")
    damage_markers: list[DamageMarkerPoint] = Field(default_factory=list, alias="damageMarkers")
    damage_repaired: bool = Field(default=False, alias="damageRepaired")
    damage_photo_stage: str | None = Field(default=None, alias="damagePhotoStage")
    damage_group_id: str | None = Field(default=None, alias="damageGroupId")
    url: str

    model_config = {"populate_by_name": True}


class MatchScoreRead(BaseModel):
    eligible: bool
    score: int
    data_coverage_pct: int = Field(alias="dataCoveragePct")
    positive_points: list[str] = Field(alias="positivePoints")
    negative_points: list[str] = Field(alias="negativePoints")
    unavailable_points: list[str] = Field(alias="unavailablePoints")
    elimination_reasons: list[str] = Field(alias="eliminationReasons")
    disclaimer: str

    model_config = {"populate_by_name": True}


class ListingSummaryRead(BaseModel):
    id: str
    draft_id: str = Field(alias="draftId")
    vehicle_id: str = Field(alias="vehicleId")
    configuration_id: str | None = Field(alias="configurationId")
    slug: str
    title: str
    status: str
    seller_profile_type: str = Field(alias="sellerProfileType")
    country_code: str = Field(alias="countryCode")
    region_label: str = Field(alias="regionLabel")
    city: str
    approximate_location_only: bool = Field(alias="approximateLocationOnly")
    accepts_exchange: bool = Field(alias="acceptsExchange")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    make_name: str | None = Field(alias="makeName")
    model_name: str | None = Field(alias="modelName")
    trim_name: str | None = Field(alias="trimName")
    model_year: int = Field(alias="modelYear")
    origin_market_code: str = Field(alias="originMarketCode")
    body_style: str | None = Field(alias="bodyStyle")
    fuel_type: str | None = Field(alias="fuelType")
    transmission_type: str | None = Field(alias="transmissionType")
    drivetrain: str | None = Field(alias="drivetrain")
    power_hp: int | None = Field(alias="powerHp")
    urban_consumption_kml_x10: int | None = Field(alias="urbanConsumptionKmlX10")
    odometer_km: int | None = Field(alias="odometerKm")
    masked_identifier: str = Field(alias="maskedIdentifier")
    cover_image_url: str | None = Field(alias="coverImageUrl")
    cover_is_virtual_environment: bool = Field(alias="coverIsVirtualEnvironment")
    match_score: MatchScoreRead | None = Field(default=None, alias="matchScore")
    published_at: str = Field(alias="publishedAt")
    public_id: str | None = Field(default=None, alias="publicId")
    public_path: str | None = Field(default=None, alias="publicPath")
    qr_target_path: str | None = Field(default=None, alias="qrTargetPath")
    organization_id: str | None = Field(default=None, alias="organizationId")
    organization_name: str | None = Field(default=None, alias="organizationName")
    organization_logo_url: str | None = Field(default=None, alias="organizationLogoUrl")
    branch_id: str | None = Field(default=None, alias="branchId")
    branch_name: str | None = Field(default=None, alias="branchName")
    stock_code: str | None = Field(default=None, alias="stockCode")
    sheet_generated_at: str | None = Field(default=None, alias="sheetGeneratedAt")
    sheet_generated_count: int = Field(default=0, alias="sheetGeneratedCount")
    responsible_seller: ListingSellerBadgeRead | None = Field(
        default=None, alias="responsibleSeller"
    )
    backup_seller: ListingSellerBadgeRead | None = Field(
        default=None, alias="backupSeller"
    )
    report_sponsorship_enabled: bool = Field(default=False, alias="reportSponsorshipEnabled")
    report_sponsorship_max_reports: int | None = Field(
        default=None, alias="reportSponsorshipMaxReports"
    )

    model_config = {"populate_by_name": True}


class TcoCalculationRequest(BaseModel):
    amount_minor: int = Field(alias="amountMinor", ge=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    monthly_km: int = Field(default=1200, alias="monthlyKm", ge=100, le=20000)
    horizon_months: int = Field(default=36, alias="horizonMonths", ge=1, le=120)
    consumption_kml_x10: int | None = Field(default=None, alias="consumptionKmlX10", gt=0)
    fuel_price_minor_per_liter: int = Field(default=620, alias="fuelPriceMinorPerLiter", gt=0)
    annual_maintenance_minor: int = Field(default=320000, alias="annualMaintenanceMinor", ge=0)
    annual_insurance_minor: int | None = Field(default=None, alias="annualInsuranceMinor", ge=0)
    annual_tax_rate_bps: int = Field(default=300, alias="annualTaxRateBps", ge=0, le=1000)
    annual_depreciation_bps: int = Field(
        default=800, alias="annualDepreciationBps", ge=0, le=3000
    )

    model_config = {"populate_by_name": True}


class TcoCalculationRead(BaseModel):
    currency_code: CurrencyCode = Field(alias="currencyCode")
    horizon_months: int = Field(alias="horizonMonths")
    acquisition_reference_minor: int = Field(alias="acquisitionReferenceMinor")
    fuel_cost_minor: int = Field(alias="fuelCostMinor")
    maintenance_cost_minor: int = Field(alias="maintenanceCostMinor")
    insurance_cost_minor: int = Field(alias="insuranceCostMinor")
    tax_cost_minor: int = Field(alias="taxCostMinor")
    depreciation_cost_minor: int = Field(alias="depreciationCostMinor")
    total_ownership_cost_minor: int = Field(alias="totalOwnershipCostMinor")
    monthly_average_minor: int = Field(alias="monthlyAverageMinor")
    excludes_purchase_price_from_sum: bool = Field(alias="excludesPurchasePriceFromSum")
    assumptions: list[str]
    missing_inputs: list[str] = Field(alias="missingInputs")
    disclaimer: str

    model_config = {"populate_by_name": True}


class ListingDetailRead(BaseModel):
    summary: ListingSummaryRead
    description: str
    exchange_notes: str | None = Field(alias="exchangeNotes")
    condition_summary: str = Field(alias="conditionSummary")
    has_service_records: bool = Field(alias="hasServiceRecords")
    maintenance_documents_count: int = Field(default=0, alias="maintenanceDocumentsCount")
    declared_annual_insurance_minor: int | None = Field(alias="declaredAnnualInsuranceMinor")
    no_damages_declared: bool = Field(default=False, alias="noDamagesDeclared")
    front_tires_condition: str | None = Field(default=None, alias="frontTiresCondition")
    rear_tires_condition: str | None = Field(default=None, alias="rearTiresCondition")
    organization_id: str | None = Field(default=None, alias="organizationId")
    organization_slug: str | None = Field(default=None, alias="organizationSlug")
    pro_seller_user_id: str | None = Field(default=None, alias="proSellerUserId")
    pro_seller_slug: str | None = Field(default=None, alias="proSellerSlug")
    seller_display_name: str | None = Field(default=None, alias="sellerDisplayName")
    seller_logo_url: str | None = Field(default=None, alias="sellerLogoUrl")
    physical_store_verified: bool = Field(default=False, alias="physicalStoreVerified")
    identity_verified: bool = Field(default=False, alias="identityVerified")
    offers_enabled: bool = Field(default=True, alias="offersEnabled")
    location_notice: str = Field(alias="locationNotice")
    steering_position: str = Field(alias="steeringPosition")
    steering_conversion_status: str = Field(alias="steeringConversionStatus")
    media: list[PublicListingMediaRead]
    specifications: list[SpecificationProvenanceRead]
    initial_tco: TcoCalculationRead = Field(alias="initialTco")

    model_config = {"populate_by_name": True}


class SearchIntentRequest(BaseModel):
    query: str = Field(min_length=2, max_length=400)
    input_mode: IntentInputMode = Field(default="text", alias="inputMode")

    model_config = {"populate_by_name": True}


class SearchIntentExtractedRead(BaseModel):
    country_code: str | None = Field(alias="countryCode")
    currency_code: str | None = Field(alias="currencyCode")
    max_amount_minor: int | None = Field(alias="maxAmountMinor")
    body_style: str | None = Field(alias="bodyStyle")
    fuel_type: str | None = Field(alias="fuelType")
    transmission_type: str | None = Field(alias="transmissionType")
    drivetrain: str | None = Field(alias="drivetrain")
    accepts_exchange: bool | None = Field(alias="acceptsExchange")
    use_case_tags: list[str] = Field(alias="useCaseTags")
    keywords: list[str]
    explanation: str
    clarifying_questions: list[str] = Field(alias="clarifyingQuestions")
    provider: str
    paid_call_blocked: bool = Field(alias="paidCallBlocked")

    model_config = {"populate_by_name": True}


class SearchIntentResponse(BaseModel):
    intent: SearchIntentExtractedRead
    listings: list[ListingSummaryRead]


class CompareTargetItem(BaseModel):
    item_type: ComparableItemType = Field(alias="itemType")
    item_id: str = Field(alias="itemId", min_length=1)

    model_config = {"populate_by_name": True}


class CompareRequest(BaseModel):
    items: list[CompareTargetItem] = Field(min_length=2, max_length=6)


class ComparedItemRead(BaseModel):
    item_type: ComparableItemType = Field(alias="itemType")
    item_id: str = Field(alias="itemId")
    origin_badge: str = Field(alias="originBadge")
    title: str
    market_or_country: str = Field(alias="marketOrCountry")
    amount_minor: int | None = Field(alias="amountMinor")
    currency_code: str | None = Field(alias="currencyCode")
    model_year: int = Field(alias="modelYear")
    body_style: str | None = Field(alias="bodyStyle")
    fuel_type: str | None = Field(alias="fuelType")
    transmission_type: str | None = Field(alias="transmissionType")
    drivetrain: str | None = Field(alias="drivetrain")
    power_hp: int | None = Field(alias="powerHp")
    torque_nm: int | None = Field(alias="torqueNm")
    urban_consumption_kml_x10: int | None = Field(alias="urbanConsumptionKmlX10")
    highway_consumption_kml_x10: int | None = Field(alias="highwayConsumptionKmlX10")
    odometer_km: int | None = Field(alias="odometerKm")
    tco_monthly_minor: int | None = Field(alias="tcoMonthlyMinor")
    tco_note: str = Field(alias="tcoNote")

    model_config = {"populate_by_name": True}


class CompareResponse(BaseModel):
    items: list[ComparedItemRead]
    comparison_notes: list[str] = Field(alias="comparisonNotes")

    model_config = {"populate_by_name": True}


class FavoriteCreateRequest(BaseModel):
    listing_id: str = Field(alias="listingId", min_length=1)

    model_config = {"populate_by_name": True}


class FavoriteRead(BaseModel):
    id: str
    listing_id: str = Field(alias="listingId")
    listing: ListingSummaryRead
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class SavedSearchCreateRequest(BaseModel):
    label: str = Field(min_length=2, max_length=100)
    query_text: str = Field(alias="queryText", min_length=1, max_length=400)
    filters: dict[str, str | int | bool | None] = Field(default_factory=dict)

    model_config = {"populate_by_name": True}


class SavedSearchRead(BaseModel):
    id: str
    label: str
    query_text: str = Field(alias="queryText")
    filters: dict[str, str | int | bool | None]
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ListingStatusUpdateRequest(BaseModel):
    status: Literal["sold", "withdrawn"]
    sale_price_minor: int | None = Field(default=None, alias="salePriceMinor", gt=0)
    reason: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class MyListingsResponse(BaseModel):
    items: list[ListingSummaryRead]
    active_private_count: int = Field(alias="activePrivateCount")
    free_private_quota_remaining: int = Field(alias="freePrivateQuotaRemaining")

    model_config = {"populate_by_name": True}


class FinancingSimulationRequest(BaseModel):
    listing_id: str | None = Field(default=None, alias="listingId")
    vehicle_price_minor: int = Field(alias="vehiclePriceMinor", gt=0)
    down_payment_minor: int = Field(default=0, alias="downPaymentMinor", ge=0)
    months: int = Field(default=48, ge=6, le=84)
    monthly_interest_rate_pct: float = Field(
        default=1.49, alias="monthlyInterestRatePct", ge=0.0, le=10.0
    )
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")

    model_config = {"populate_by_name": True}


class FinancingSimulationResponse(BaseModel):
    currency_code: CurrencyCode = Field(alias="currencyCode")
    vehicle_price_minor: int = Field(alias="vehiclePriceMinor")
    down_payment_minor: int = Field(alias="downPaymentMinor")
    financed_amount_minor: int = Field(alias="financedAmountMinor")
    months: int
    monthly_interest_rate_pct: float = Field(alias="monthlyInterestRatePct")
    monthly_payment_minor: int = Field(alias="monthlyPaymentMinor")
    total_paid_minor: int = Field(alias="totalPaidMinor")
    total_interest_minor: int = Field(alias="totalInterestMinor")
    is_pure_math_simulation: bool = Field(default=True, alias="isPureMathSimulation")
    disclaimer: str

    model_config = {"populate_by_name": True}
