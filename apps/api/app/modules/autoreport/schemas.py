"""Schemas Pydantic v2 (camelCase) do módulo AutoReport (Fase 4)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

IdentifierType = Literal["vin_iso17", "chassis_jdm", "chassis_non_standard"]
AccessType = Literal["free_beta", "sponsored_by_seller", "purchased", "dealer_credit"]


class AvailabilityCheckRequest(BaseModel):
    identifier_value: str | None = Field(default=None, alias="identifierValue", max_length=64)
    identifier_type: IdentifierType | None = Field(default=None, alias="identifierType")
    listing_id: str | None = Field(default=None, alias="listingId", max_length=120)

    model_config = {"populate_by_name": True}


class AvailabilityCheckRead(BaseModel):
    available: bool
    eligibility_status: str = Field(alias="eligibilityStatus")
    reason: str
    masked_identifier: str | None = Field(default=None, alias="maskedIdentifier")
    vehicle_label: str | None = Field(default=None, alias="vehicleLabel")
    manufacture_year: int | None = Field(default=None, alias="manufactureYear")
    model_year: int | None = Field(default=None, alias="modelYear")
    sponsored_by_seller: bool = Field(default=False, alias="sponsoredBySeller")
    sponsorship_remaining: int | None = Field(default=None, alias="sponsorshipRemaining")
    paywall_enabled: bool = Field(default=False, alias="paywallEnabled")
    price_label: str = Field(alias="priceLabel")
    scope_categories: list[str] = Field(default_factory=list, alias="scopeCategories")
    limitations_notice: str = Field(alias="limitationsNotice")
    listing_id: str | None = Field(default=None, alias="listingId")

    model_config = {"populate_by_name": True}


class GenerateReportRequest(BaseModel):
    identifier_value: str | None = Field(default=None, alias="identifierValue", max_length=64)
    identifier_type: IdentifierType | None = Field(default=None, alias="identifierType")
    listing_id: str | None = Field(default=None, alias="listingId", max_length=120)
    idempotency_key: str | None = Field(default=None, alias="idempotencyKey", max_length=120)

    model_config = {"populate_by_name": True}


class ReportLibraryItemRead(BaseModel):
    id: str
    report_code: str = Field(alias="reportCode")
    version_number: int = Field(alias="versionNumber")
    access_type: str = Field(alias="accessType")
    sponsored_by_seller: bool = Field(default=False, alias="sponsoredBySeller")
    status: str
    cutoff_at: str = Field(alias="cutoffAt")
    masked_identifier: str = Field(alias="maskedIdentifier")
    vehicle_label: str = Field(alias="vehicleLabel")
    manufacture_year: int | None = Field(default=None, alias="manufactureYear")
    model_year: int | None = Field(default=None, alias="modelYear")
    listing_id: str | None = Field(default=None, alias="listingId")
    has_newer_events: bool = Field(default=False, alias="hasNewerEvents")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ReportDetailRead(BaseModel):
    id: str
    report_code: str = Field(alias="reportCode")
    authenticity_token: str = Field(alias="authenticityToken")
    version_number: int = Field(alias="versionNumber")
    pipeline_version: str = Field(alias="pipelineVersion")
    access_type: str = Field(alias="accessType")
    sponsored_by_seller: bool = Field(default=False, alias="sponsoredBySeller")
    status: str
    cutoff_at: str = Field(alias="cutoffAt")
    masked_identifier: str = Field(alias="maskedIdentifier")
    vehicle_summary: dict[str, Any] = Field(alias="vehicleSummary")
    dataset: dict[str, Any]
    has_newer_events: bool = Field(default=False, alias="hasNewerEvents")
    newer_events_count: int = Field(default=0, alias="newerEventsCount")
    pdf_available: bool = Field(default=False, alias="pdfAvailable")
    disclaimer: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ReportAuthenticityRead(BaseModel):
    valid: bool
    report_code: str | None = Field(default=None, alias="reportCode")
    cutoff_at: str | None = Field(default=None, alias="cutoffAt")
    masked_identifier: str | None = Field(default=None, alias="maskedIdentifier")
    pipeline_version: str | None = Field(default=None, alias="pipelineVersion")
    status: str | None = Field(default=None)
    notice: str

    model_config = {"populate_by_name": True}
