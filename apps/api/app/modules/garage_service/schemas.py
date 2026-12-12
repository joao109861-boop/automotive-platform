"""Schemas Pydantic (OpenAPI camelCase) para AutoPassport, Garagem e Oficinas (Etapa 08)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.modules.marketplace.schemas import CountryCode, CurrencyCode

EvidenceLevel = Literal["declared", "documented", "partner_verified", "inspected"]
MaintenanceProofStatus = Literal["confirmed", "unconfirmed_no_proof"]
PlanRuleStatus = Literal["overdue", "due_soon", "upcoming", "unconfirmed_no_history"]


class OdometerRecordCreateRequest(BaseModel):
    reading_km: int = Field(alias="readingKm", ge=0, le=2_000_000)
    source_label: str = Field(
        default="Painel / Registro do proprietário",
        alias="sourceLabel",
        min_length=2,
        max_length=120,
    )
    evidence_level: EvidenceLevel = Field(default="declared", alias="evidenceLevel")

    model_config = {"populate_by_name": True}


class OdometerRecordRead(BaseModel):
    id: str
    reading_km: int = Field(alias="readingKm")
    recorded_at: str = Field(alias="recordedAt")
    evidence_level: EvidenceLevel = Field(alias="evidenceLevel")
    source_label: str = Field(alias="sourceLabel")
    rollback_review_flagged: bool = Field(alias="rollbackReviewFlagged")
    review_note: str | None = Field(alias="reviewNote")

    model_config = {"populate_by_name": True}


class VehicleHistoryEventRead(BaseModel):
    id: str
    event_type: str = Field(alias="eventType")
    evidence_level: EvidenceLevel = Field(alias="evidenceLevel")
    title: str
    summary: str
    occurred_at: str = Field(alias="occurredAt")

    model_config = {"populate_by_name": True}


class MaintenanceRecordCreateRequest(BaseModel):
    service_code: str | None = Field(default=None, alias="serviceCode", max_length=60)
    title: str = Field(min_length=3, max_length=160)
    category: str = Field(min_length=2, max_length=60)
    performed_at: str = Field(alias="performedAt", min_length=8, max_length=40)
    odometer_km: int | None = Field(default=None, alias="odometerKm", ge=0, le=2_000_000)
    total_cost_minor: int | None = Field(default=None, alias="totalCostMinor", ge=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    evidence_level: EvidenceLevel = Field(default="declared", alias="evidenceLevel")
    proof_document_ref: str | None = Field(
        default=None, alias="proofDocumentRef", max_length=240
    )
    notes: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


class MaintenanceRecordRead(BaseModel):
    id: str
    vehicle_id: str = Field(alias="vehicleId")
    workshop_id: str | None = Field(alias="workshopId")
    service_code: str | None = Field(alias="serviceCode")
    title: str
    category: str
    performed_at: str = Field(alias="performedAt")
    odometer_km: int | None = Field(alias="odometerKm")
    total_cost_minor: int | None = Field(alias="totalCostMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    evidence_level: EvidenceLevel = Field(alias="evidenceLevel")
    proof_document_ref: str | None = Field(alias="proofDocumentRef")
    warranty_days: int | None = Field(alias="warrantyDays")
    notes: str | None

    model_config = {"populate_by_name": True}


class PassportRead(BaseModel):
    vehicle_id: str = Field(alias="vehicleId")
    configuration_id: str | None = Field(alias="configurationId")
    masked_identifier: str = Field(alias="maskedIdentifier")
    model_year: int = Field(alias="modelYear")
    origin_market_code: str = Field(alias="originMarketCode")
    current_odometer_km: int | None = Field(alias="currentOdometerKm")
    has_rollback_review_flag: bool = Field(alias="hasRollbackReviewFlag")
    previous_owners_count: int = Field(alias="previousOwnersCount")
    previous_owner_identity_protected: bool = Field(
        default=True, alias="previousOwnerIdentityProtected"
    )
    odometer_records: list[OdometerRecordRead] = Field(alias="odometerRecords")
    maintenance_records: list[MaintenanceRecordRead] = Field(alias="maintenanceRecords")
    history_events: list[VehicleHistoryEventRead] = Field(alias="historyEvents")

    model_config = {"populate_by_name": True}


class OwnershipTransferRequest(BaseModel):
    new_owner_email: str = Field(alias="newOwnerEmail", min_length=5, max_length=180)
    transfer_note: str | None = Field(default=None, alias="transferNote", max_length=300)

    model_config = {"populate_by_name": True}


class OwnershipTransferResponse(BaseModel):
    vehicle_id: str = Field(alias="vehicleId")
    transferred: bool
    previous_owner_identity_protected: bool = Field(
        default=True, alias="previousOwnerIdentityProtected"
    )
    history_preserved: bool = Field(default=True, alias="historyPreserved")

    model_config = {"populate_by_name": True}


class ManualEditionRead(BaseModel):
    id: str
    title: str
    edition_year: int = Field(alias="editionYear")
    market_code: str = Field(alias="marketCode")
    official_source_url: str | None = Field(alias="officialSourceUrl")
    distribution_policy_status: str = Field(alias="distributionPolicyStatus")

    model_config = {"populate_by_name": True}


class MaintenanceRuleDueRead(BaseModel):
    service_code: str = Field(alias="serviceCode")
    title: str
    category: str
    interval_km: int = Field(alias="intervalKm")
    interval_months: int = Field(alias="intervalMonths")
    severe_usage_applied: bool = Field(alias="severeUsageApplied")
    last_performed_km: int | None = Field(alias="lastPerformedKm")
    last_performed_at: str | None = Field(alias="lastPerformedAt")
    next_due_km: int | None = Field(alias="nextDueKm")
    km_remaining: int | None = Field(alias="kmRemaining")
    projected_months_to_due: int | None = Field(alias="projectedMonthsToDue")
    proof_status: MaintenanceProofStatus = Field(alias="proofStatus")
    status: PlanRuleStatus
    source_section_ref: str | None = Field(alias="sourceSectionRef")

    model_config = {"populate_by_name": True}


class MaintenancePlanRead(BaseModel):
    vehicle_id: str = Field(alias="vehicleId")
    configuration_id: str | None = Field(alias="configurationId")
    plan_status: Literal["available_authorized", "unavailable_no_authorized_manual"] = Field(
        alias="planStatus"
    )
    current_odometer_km: int | None = Field(alias="currentOdometerKm")
    monthly_km: int = Field(alias="monthlyKm")
    severe_usage: bool = Field(alias="severeUsage")
    manual_edition: ManualEditionRead | None = Field(alias="manualEdition")
    rules: list[MaintenanceRuleDueRead]
    disclaimer: str

    model_config = {"populate_by_name": True}


class WorkshopCatalogItemCreate(BaseModel):
    service_code: str = Field(alias="serviceCode", min_length=2, max_length=60)
    title: str = Field(min_length=3, max_length=140)
    category: str = Field(min_length=2, max_length=60)
    estimated_duration_minutes: int = Field(
        default=90, alias="estimatedDurationMinutes", ge=15, le=2880
    )
    reference_price_minor: int | None = Field(
        default=None, alias="referencePriceMinor", ge=0
    )
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    warranty_days: int = Field(default=90, alias="warrantyDays", ge=0, le=1095)

    model_config = {"populate_by_name": True}


class WorkshopCreateRequest(BaseModel):
    organization_id: str = Field(alias="organizationId", min_length=1)
    name: str = Field(min_length=3, max_length=140)
    country_code: CountryCode = Field(default="BR", alias="countryCode")
    city: str = Field(min_length=2, max_length=100)
    region_label: str = Field(alias="regionLabel", min_length=2, max_length=120)
    commercial_address: str | None = Field(
        default=None, alias="commercialAddress", max_length=240
    )
    provider_categories: list[str] = Field(alias="providerCategories", min_length=1)
    certifications: list[str] = Field(default_factory=list)
    specialized_makes: list[str] = Field(default_factory=list, alias="specializedMakes")
    services: list[WorkshopCatalogItemCreate] = Field(default_factory=list)

    model_config = {"populate_by_name": True}


class WorkshopRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    name: str
    country_code: str = Field(alias="countryCode")
    city: str
    region_label: str = Field(alias="regionLabel")
    commercial_address: str | None = Field(alias="commercialAddress")
    provider_categories: list[str] = Field(alias="providerCategories")
    certifications: list[str]
    specialized_makes: list[str] = Field(alias="specializedMakes")
    services: list[WorkshopCatalogItemCreate]
    monthly_subscription_status: str = Field(alias="monthlySubscriptionStatus")
    external_payment_notice: str = Field(alias="externalPaymentNotice")

    model_config = {"populate_by_name": True}


class ServiceRequestCreateRequest(BaseModel):
    vehicle_id: str = Field(alias="vehicleId", min_length=1)
    category: str = Field(min_length=2, max_length=60)
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=8, max_length=1000)
    country_code: CountryCode = Field(default="BR", alias="countryCode")
    city: str = Field(min_length=2, max_length=100)
    preferred_date: str | None = Field(default=None, alias="preferredDate", max_length=32)
    odometer_km: int | None = Field(default=None, alias="odometerKm", ge=0, le=2_000_000)
    authorized_share_vehicle_history: bool = Field(
        default=True, alias="authorizedShareVehicleHistory"
    )

    model_config = {"populate_by_name": True}


class ServiceQuoteCreateRequest(BaseModel):
    workshop_id: str = Field(alias="workshopId", min_length=1)
    parts_cost_minor: int = Field(alias="partsCostMinor", ge=0)
    labor_cost_minor: int = Field(alias="laborCostMinor", ge=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    estimated_days: int = Field(default=1, alias="estimatedDays", ge=1, le=90)
    warranty_days: int = Field(default=90, alias="warrantyDays", ge=0, le=1095)
    notes: str | None = Field(default=None, max_length=500)

    model_config = {"populate_by_name": True}


class ServiceQuoteRead(BaseModel):
    id: str
    service_request_id: str = Field(alias="serviceRequestId")
    workshop_id: str = Field(alias="workshopId")
    workshop_name: str = Field(alias="workshopName")
    parts_cost_minor: int = Field(alias="partsCostMinor")
    labor_cost_minor: int = Field(alias="laborCostMinor")
    total_cost_minor: int = Field(alias="totalCostMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    estimated_days: int = Field(alias="estimatedDays")
    warranty_days: int = Field(alias="warrantyDays")
    notes: str | None
    status: str
    payment_notice: str = Field(alias="paymentNotice")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ServiceRequestRead(BaseModel):
    id: str
    vehicle_id: str = Field(alias="vehicleId")
    masked_identifier: str = Field(alias="maskedIdentifier")
    category: str
    title: str
    description: str
    country_code: str = Field(alias="countryCode")
    city: str
    preferred_date: str | None = Field(alias="preferredDate")
    odometer_km: int | None = Field(alias="odometerKm")
    status: str
    quotes: list[ServiceQuoteRead]
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class AppointmentCreateRequest(BaseModel):
    service_request_id: str = Field(alias="serviceRequestId", min_length=1)
    service_quote_id: str = Field(alias="serviceQuoteId", min_length=1)
    scheduled_for: str = Field(alias="scheduledFor", min_length=8, max_length=40)

    model_config = {"populate_by_name": True}


class AppointmentCompleteRequest(BaseModel):
    service_code: str | None = Field(default=None, alias="serviceCode", max_length=60)
    completion_odometer_km: int | None = Field(
        default=None, alias="completionOdometerKm", ge=0, le=2_000_000
    )
    proof_reference: str | None = Field(default=None, alias="proofReference", max_length=240)
    completion_notes: str | None = Field(
        default=None, alias="completionNotes", max_length=500
    )

    model_config = {"populate_by_name": True}


class AppointmentRead(BaseModel):
    id: str
    service_request_id: str = Field(alias="serviceRequestId")
    service_quote_id: str = Field(alias="serviceQuoteId")
    workshop_id: str = Field(alias="workshopId")
    workshop_name: str = Field(alias="workshopName")
    vehicle_id: str = Field(alias="vehicleId")
    scheduled_for: str = Field(alias="scheduledFor")
    status: str
    completion_odometer_km: int | None = Field(alias="completionOdometerKm")
    proof_reference: str | None = Field(alias="proofReference")
    maintenance_record_id: str | None = Field(alias="maintenanceRecordId")
    payment_notice: str = Field(alias="paymentNotice")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}
