"""Schemas Pydantic v2 (camelCase) do módulo AutoPassport (Fase 3)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

DisputeTargetType = Literal[
    "history_event",
    "odometer_record",
    "damage_record",
    "identity_audit",
]
DisputeDecision = Literal["approved_corrected", "rejected"]
InspectionType = Literal[
    "pre_purchase",
    "workshop_check",
    "paint_tires",
    "emissions",
    "admin_audit",
]
MeasurementMetricType = Literal[
    "paint_thickness",
    "tire_tread",
    "battery",
    "emissions",
    "other",
]


class AutoPassportEligibilityRead(BaseModel):
    vehicle_id: str = Field(alias="vehicleId")
    status: str
    eligible: bool
    manufacture_year: int | None = Field(alias="manufactureYear")
    reference_year: int = Field(alias="referenceYear")
    vehicle_age_years: int | None = Field(alias="vehicleAgeYears")
    max_age_years: int = Field(alias="maxAgeYears")
    is_within_age_limit: bool = Field(alias="isWithinAgeLimit")
    has_minimum_content: bool = Field(alias="hasMinimumContent")
    odometer_readings_count: int = Field(alias="odometerReadingsCount")
    listing_snapshots_count: int = Field(alias="listingSnapshotsCount")
    history_events_count: int = Field(alias="historyEventsCount")
    maintenance_records_count: int = Field(alias="maintenanceRecordsCount")
    inspections_count: int = Field(alias="inspectionsCount")
    photo_history_count: int = Field(alias="photoHistoryCount")
    reason: str

    model_config = {"populate_by_name": True}


class AdminVehicleLookupRequest(BaseModel):
    query: str = Field(min_length=3, max_length=64)
    identifier_type: Literal["vin_iso17", "chassis_jdm", "chassis_non_standard"] | None = Field(
        default=None, alias="identifierType"
    )

    model_config = {"populate_by_name": True}


class InspectionMeasurementInput(BaseModel):
    component_key: str = Field(alias="componentKey", min_length=2, max_length=80)
    metric_type: MeasurementMetricType = Field(alias="metricType")
    measured_value: str = Field(alias="measuredValue", min_length=1, max_length=40)
    unit: str = Field(min_length=1, max_length=16)
    method: str | None = Field(default=None, max_length=80)
    equipment: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class InspectionMeasurementRead(BaseModel):
    id: str
    component_key: str = Field(alias="componentKey")
    metric_type: str = Field(alias="metricType")
    measured_value: str = Field(alias="measuredValue")
    unit: str
    method: str | None
    equipment: str | None
    notes: str | None

    model_config = {"populate_by_name": True}


class InspectionCreateRequest(BaseModel):
    vehicle_id: str = Field(alias="vehicleId", min_length=1)
    organization_id: str | None = Field(default=None, alias="organizationId")
    inspection_type: InspectionType = Field(alias="inspectionType")
    country_code: Literal["BR", "PY"] = Field(default="BR", alias="countryCode")
    odometer_km: int | None = Field(default=None, alias="odometerKm", ge=0, le=2_000_000)
    summary: str = Field(min_length=5, max_length=600)
    performed_at: str | None = Field(default=None, alias="performedAt")
    measurements: list[InspectionMeasurementInput] = Field(default_factory=list, max_length=50)

    model_config = {"populate_by_name": True}


class InspectionRead(BaseModel):
    id: str
    vehicle_id: str = Field(alias="vehicleId")
    inspection_type: str = Field(alias="inspectionType")
    country_code: str = Field(alias="countryCode")
    odometer_km: int | None = Field(alias="odometerKm")
    summary: str
    evidence_level: str = Field(alias="evidenceLevel")
    performed_at: str = Field(alias="performedAt")
    status: str
    measurements: list[InspectionMeasurementRead]

    model_config = {"populate_by_name": True}


class DisputeCreateRequest(BaseModel):
    vehicle_id: str = Field(alias="vehicleId", min_length=1)
    target_type: DisputeTargetType = Field(alias="targetType")
    target_id: str = Field(alias="targetId", min_length=1)
    reason: str = Field(min_length=10, max_length=600)
    evidence_notes: str | None = Field(default=None, alias="evidenceNotes", max_length=600)

    model_config = {"populate_by_name": True}


class DisputeResolveRequest(BaseModel):
    decision: DisputeDecision
    resolution_notes: str = Field(alias="resolutionNotes", min_length=5, max_length=600)
    corrected_odometer_km: int | None = Field(
        default=None, alias="correctedOdometerKm", ge=0, le=2_000_000
    )

    model_config = {"populate_by_name": True}


class DisputeRead(BaseModel):
    id: str
    vehicle_id: str = Field(alias="vehicleId")
    target_type: str = Field(alias="targetType")
    target_id: str = Field(alias="targetId")
    reason: str
    evidence_notes: str | None = Field(alias="evidenceNotes")
    status: str
    resolution_notes: str | None = Field(alias="resolutionNotes")
    superseding_event_id: str | None = Field(alias="supersedingEventId")
    created_at: str = Field(alias="createdAt")
    resolved_at: str | None = Field(alias="resolvedAt")

    model_config = {"populate_by_name": True}


class IdentityAuditReviewRequest(BaseModel):
    decision: Literal["resolved", "rejected"] = "resolved"
    notes: str | None = Field(default=None, max_length=400)


class IdentityAuditRead(BaseModel):
    id: str
    provisional_vehicle_id: str | None = Field(alias="provisionalVehicleId")
    canonical_vehicle_id: str = Field(alias="canonicalVehicleId")
    draft_id: str | None = Field(alias="draftId")
    resolution_action: str = Field(alias="resolutionAction")
    mismatch: dict[str, Any] | None = None
    review_status: str = Field(alias="reviewStatus")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class FlaggedOdometerRead(BaseModel):
    id: str
    vehicle_id: str = Field(alias="vehicleId")
    reading_km: int = Field(alias="readingKm")
    raw_value: int | None = Field(alias="rawValue")
    original_unit: str = Field(alias="originalUnit")
    source_label: str = Field(alias="sourceLabel")
    recorded_at: str = Field(alias="recordedAt")
    review_note: str | None = Field(alias="reviewNote")

    model_config = {"populate_by_name": True}


class AutoPassportOperationalMetricsRead(BaseModel):
    total_drafts_count: int = Field(alias="totalDraftsCount")
    drafts_with_vin_count: int = Field(alias="draftsWithVinCount")
    published_listings_count: int = Field(alias="publishedListingsCount")
    total_vehicles_count: int = Field(alias="totalVehiclesCount")
    total_photo_history_count: int = Field(alias="totalPhotoHistoryCount")
    total_damage_records_count: int = Field(alias="totalDamageRecordsCount")
    total_maintenance_documents_count: int = Field(alias="totalMaintenanceDocumentsCount")
    total_inspections_count: int = Field(alias="totalInspectionsCount")
    total_reports_generated_count: int = Field(alias="totalReportsGeneratedCount")
    sponsored_reports_count: int = Field(alias="sponsoredReportsCount")
    total_availability_checks_count: int = Field(alias="totalAvailabilityChecksCount")
    total_acquisitions_evaluated_count: int = Field(alias="totalAcquisitionsEvaluatedCount")

    model_config = {"populate_by_name": True}


class AdminAutoPassportOverviewRead(BaseModel):
    pending_identity_audits_count: int = Field(alias="pendingIdentityAuditsCount")
    open_disputes_count: int = Field(alias="openDisputesCount")
    flagged_odometers_count: int = Field(alias="flaggedOdometersCount")
    total_snapshots_count: int = Field(alias="totalSnapshotsCount")
    total_passages_count: int = Field(alias="totalPassagesCount")
    pending_identity_audits: list[IdentityAuditRead] = Field(alias="pendingIdentityAudits")
    open_disputes: list[DisputeRead] = Field(alias="openDisputes")
    flagged_odometers: list[FlaggedOdometerRead] = Field(alias="flaggedOdometerRecords")
    metrics: AutoPassportOperationalMetricsRead | None = None

    model_config = {"populate_by_name": True}


class AdminVehicleTimelineRead(BaseModel):
    vehicle: dict[str, Any]
    eligibility: AutoPassportEligibilityRead
    snapshots: list[dict[str, Any]]
    passages: list[dict[str, Any]]
    odometer_records: list[dict[str, Any]] = Field(alias="odometerRecords")
    photo_history: list[dict[str, Any]] = Field(alias="photoHistory")
    damage_records: list[dict[str, Any]] = Field(alias="damageRecords")
    inspections: list[InspectionRead]
    history_events: list[dict[str, Any]] = Field(alias="historyEvents")
    identity_audits: list[IdentityAuditRead] = Field(alias="identityAudits")
    disputes: list[DisputeRead]
    documents: list[dict[str, Any]] = Field(default_factory=list)

    model_config = {"populate_by_name": True}
