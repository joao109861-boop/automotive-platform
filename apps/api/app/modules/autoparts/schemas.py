"""Schemas Pydantic (OpenAPI camelCase) para AutoParts Connect (Etapa 09)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.modules.marketplace.schemas import CountryCode, CurrencyCode

PartCondition = Literal["new_genuine", "new_oem", "new_aftermarket"]
PartsSearchInputMode = Literal["text", "voice", "photo_sandbox", "oem"]
CompatibilityConfidence = Literal[
    "confirmed_oem", "probable_verify_vin", "uncertain_needs_details"
]


class PartsCategoryRead(BaseModel):
    code: str
    name_pt: str = Field(alias="namePt")
    name_es: str = Field(alias="nameEs")

    model_config = {"populate_by_name": True}


class PartsSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=240)
    input_mode: PartsSearchInputMode = Field(default="text", alias="inputMode")
    configuration_id: str | None = Field(default=None, alias="configurationId")

    model_config = {"populate_by_name": True}


class PartsSearchItemRead(BaseModel):
    part_catalog_id: str | None = Field(alias="partCatalogId")
    supplier_product_id: str | None = Field(alias="supplierProductId")
    supplier_name: str | None = Field(alias="supplierName")
    category_code: str = Field(alias="categoryCode")
    title: str
    oem_code: str | None = Field(alias="oemCode")
    equivalent_codes: list[str] = Field(alias="equivalentCodes")
    manufacturer_brand: str = Field(alias="manufacturerBrand")
    condition: str
    reference_price_min_minor: int | None = Field(alias="referencePriceMinMinor")
    reference_price_max_minor: int | None = Field(alias="referencePriceMaxMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    compatibility_confidence: CompatibilityConfidence = Field(alias="compatibilityConfidence")
    compatibility_notes: str = Field(alias="compatibilityNotes")

    model_config = {"populate_by_name": True}


class PartsSearchResponse(BaseModel):
    query: str
    input_mode: PartsSearchInputMode = Field(alias="inputMode")
    extracted_oem_code: str | None = Field(alias="extractedOemCode")
    inferred_category: str | None = Field(alias="inferredCategory")
    lead_generated: bool = Field(default=False, alias="leadGenerated")
    paid_call_blocked: bool = Field(alias="paidCallBlocked")
    compatibility_warning: str | None = Field(alias="compatibilityWarning")
    clarifying_questions: list[str] = Field(alias="clarifyingQuestions")
    no_lead_notice: str = Field(alias="noLeadNotice")
    results: list[PartsSearchItemRead]

    model_config = {"populate_by_name": True}


class PartsSupplierCreateRequest(BaseModel):
    organization_id: str = Field(alias="organizationId", min_length=1)
    name: str = Field(min_length=3, max_length=140)
    country_code: CountryCode = Field(default="BR", alias="countryCode")
    city: str = Field(min_length=2, max_length=100)
    region_label: str = Field(alias="regionLabel", min_length=2, max_length=120)
    delivery_modes: list[str] = Field(alias="deliveryModes", min_length=1)
    category_codes: list[str] = Field(default_factory=list, alias="categoryCodes")
    specialized_makes: list[str] = Field(default_factory=list, alias="specializedMakes")

    model_config = {"populate_by_name": True}


class PartsSupplierRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    name: str
    country_code: str = Field(alias="countryCode")
    city: str
    region_label: str = Field(alias="regionLabel")
    delivery_modes: list[str] = Field(alias="deliveryModes")
    category_codes: list[str] = Field(alias="categoryCodes")
    specialized_makes: list[str] = Field(alias="specializedMakes")
    has_optional_catalog: bool = Field(alias="hasOptionalCatalog")
    modular_subscription_status: str = Field(alias="modularSubscriptionStatus")
    public_reviews_disabled: bool = Field(default=True, alias="publicReviewsDisabled")
    inventory_tracking_disabled: bool = Field(default=True, alias="inventoryTrackingDisabled")

    model_config = {"populate_by_name": True}


class SupplierProductCreateRequest(BaseModel):
    category_code: str = Field(alias="categoryCode", min_length=2)
    title: str = Field(min_length=3, max_length=160)
    manufacturer_brand: str = Field(alias="manufacturerBrand", min_length=2, max_length=80)
    oem_code: str | None = Field(default=None, alias="oemCode", max_length=60)
    equivalent_codes: list[str] = Field(default_factory=list, alias="equivalentCodes")
    application_summary: str = Field(alias="applicationSummary", min_length=3, max_length=240)
    condition: PartCondition = "new_oem"
    optional_price_minor: int | None = Field(default=None, alias="optionalPriceMinor", gt=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    warranty_days: int = Field(default=90, alias="warrantyDays", ge=0, le=1095)
    description: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


class SupplierProductRead(BaseModel):
    id: str
    supplier_id: str = Field(alias="supplierId")
    category_code: str = Field(alias="categoryCode")
    title: str
    manufacturer_brand: str = Field(alias="manufacturerBrand")
    oem_code: str | None = Field(alias="oemCode")
    condition: PartCondition
    optional_price_minor: int | None = Field(alias="optionalPriceMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    warranty_days: int = Field(alias="warrantyDays")
    inventory_note: str = Field(alias="inventoryNote")

    model_config = {"populate_by_name": True}


class PartsRequestCreateRequest(BaseModel):
    vehicle_id: str | None = Field(default=None, alias="vehicleId")
    configuration_id: str | None = Field(default=None, alias="configurationId")
    category_code: str = Field(alias="categoryCode", min_length=2)
    part_query: str = Field(alias="partQuery", min_length=3, max_length=240)
    oem_code: str | None = Field(default=None, alias="oemCode", max_length=60)
    vehicle_summary: str = Field(alias="vehicleSummary", min_length=3, max_length=200)
    country_code: CountryCode = Field(default="BR", alias="countryCode")
    city: str = Field(min_length=2, max_length=100)
    preferred_part_type: Literal["any", "new_genuine", "new_oem", "new_aftermarket"] = Field(
        default="any", alias="preferredPartType"
    )
    authorized_distribution: bool = Field(alias="authorizedDistribution")
    idempotency_key: str = Field(alias="idempotencyKey", min_length=4, max_length=120)

    model_config = {"populate_by_name": True}


class PartsQuoteCreateRequest(BaseModel):
    supplier_id: str = Field(alias="supplierId", min_length=1)
    total_price_minor: int = Field(alias="totalPriceMinor", gt=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    manufacturer_brand: str = Field(alias="manufacturerBrand", min_length=2, max_length=80)
    condition: PartCondition = "new_oem"
    oem_code_confirmed: str | None = Field(default=None, alias="oemCodeConfirmed", max_length=60)
    delivery_days: int = Field(default=2, alias="deliveryDays", ge=0, le=90)
    warranty_days: int = Field(default=90, alias="warrantyDays", ge=0, le=1095)
    notes: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


class PartsQuoteRead(BaseModel):
    id: str
    parts_request_id: str = Field(alias="partsRequestId")
    supplier_id: str = Field(alias="supplierId")
    supplier_name: str = Field(alias="supplierName")
    total_price_minor: int = Field(alias="totalPriceMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    manufacturer_brand: str = Field(alias="manufacturerBrand")
    condition: PartCondition
    oem_code_confirmed: str | None = Field(alias="oemCodeConfirmed")
    delivery_days: int = Field(alias="deliveryDays")
    warranty_days: int = Field(alias="warrantyDays")
    availability_confirmed_in_quote: bool = Field(alias="availabilityConfirmedInQuote")
    notes: str | None
    status: str
    payment_notice: str = Field(alias="paymentNotice")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class PartsRequestRead(BaseModel):
    id: str
    category_code: str = Field(alias="categoryCode")
    part_query: str = Field(alias="partQuery")
    oem_code: str | None = Field(alias="oemCode")
    vehicle_summary: str = Field(alias="vehicleSummary")
    country_code: str = Field(alias="countryCode")
    city: str
    compatibility_status: str = Field(alias="compatibilityStatus")
    status: str
    delivered_lead_count: int = Field(alias="deliveredLeadCount")
    quotes: list[PartsQuoteRead]
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class PartsQuoteSelectResponse(BaseModel):
    quote_id: str = Field(alias="quoteId")
    status: str
    whatsapp_url: str = Field(alias="whatsappUrl")
    payment_notice: str = Field(alias="paymentNotice")

    model_config = {"populate_by_name": True}


class PartsSalesReportCreateRequest(BaseModel):
    parts_request_id: str = Field(alias="partsRequestId", min_length=1)
    parts_quote_id: str | None = Field(default=None, alias="partsQuoteId")
    supplier_id: str = Field(alias="supplierId", min_length=1)
    declared_amount_minor: int | None = Field(default=None, alias="declaredAmountMinor", gt=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    notes: str | None = Field(default=None, max_length=400)

    model_config = {"populate_by_name": True}


class PartsSalesReportRead(BaseModel):
    id: str
    parts_request_id: str = Field(alias="partsRequestId")
    supplier_id: str = Field(alias="supplierId")
    declared_amount_minor: int | None = Field(alias="declaredAmountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    evidence_status: str = Field(alias="evidenceStatus")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class PartsSupplierDashboardRead(BaseModel):
    supplier: PartsSupplierRead
    leads_received: int = Field(alias="leadsReceived")
    leads_pending: int = Field(alias="leadsPending")
    quotes_submitted: int = Field(alias="quotesSubmitted")
    declared_sales_count: int = Field(alias="declaredSalesCount")
    conversion_rate_pct: int = Field(alias="conversionRatePct")
    average_ticket_minor: int | None = Field(alias="averageTicketMinor")

    model_config = {"populate_by_name": True}
