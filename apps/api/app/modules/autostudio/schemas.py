"""Schemas Pydantic (contrato OpenAPI camelCase) para AutoStudio (Etapa 05)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

CurrencyCode = Literal["BRL", "PYG", "USD"]
DamageType = Literal[
    "scratch",
    "dent",
    "paint",
    "repaired_touchup",
    "wheel_tire",
    "interior",
    "glass_light",
    "other",
]
TireCondition = Literal[
    "at_limit",
    "25_pct",
    "50_pct",
    "75_pct",
    "newly_replaced",
]


class DamageMarkerPoint(BaseModel):
    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    r: float = Field(default=0.08, ge=0.02, le=0.35)
DraftStatus = Literal[
    "draft",
    "under_review",
    "report_available",
    "in_preparation",
    "re_evaluating",
    "ready",
    "blocked",
]
JobType = Literal["anonymize_original", "showroom_compose"]
JobStatus = Literal["queued", "running", "succeeded", "failed", "cancelled"]
ApprovalDecision = Literal["approved", "rejected"]
ModerationReviewDecision = Literal["approved", "resolved", "rejected"]
RecommendationStatus = Literal[
    "pending",
    "resolved",
    "awaiting_proof",
    "verified",
    "not_applicable",
    "dismissed",
]


class ShowroomTemplateRead(BaseModel):
    id: str
    slug: str
    name_pt: str = Field(alias="namePt")
    name_es: str = Field(alias="nameEs")
    category_tags: list[str] = Field(alias="categoryTags")
    supported_angles: list[str] = Field(alias="supportedAngles")
    palette_top_hex: str = Field(alias="paletteTopHex")
    palette_bottom_hex: str = Field(alias="paletteBottomHex")
    floor_hex: str = Field(alias="floorHex")
    accent_hex: str = Field(alias="accentHex")
    license_status: str = Field(alias="licenseStatus")
    is_recommended: bool = Field(default=False, alias="isRecommended")

    model_config = {"populate_by_name": True}


class ShowroomBrandingUpsertRequest(BaseModel):
    brand_label: str = Field(alias="brandLabel", min_length=2, max_length=60)
    primary_color_hex: str = Field(alias="primaryColorHex", pattern=r"^#[0-9A-Fa-f]{6}$")
    accent_color_hex: str = Field(alias="accentColorHex", pattern=r"^#[0-9A-Fa-f]{6}$")
    logo_text_override: str | None = Field(default=None, alias="logoTextOverride", max_length=40)

    model_config = {"populate_by_name": True}


class ShowroomBrandingRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    brand_label: str = Field(alias="brandLabel")
    primary_color_hex: str = Field(alias="primaryColorHex")
    accent_color_hex: str = Field(alias="accentColorHex")
    logo_text_override: str | None = Field(alias="logoTextOverride")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class PhotoCaptureStepRead(BaseModel):
    code: str
    sort_order: int = Field(alias="sortOrder")
    is_required: bool = Field(alias="isRequired")
    angle_group: str = Field(alias="angleGroup")
    title_pt: str = Field(alias="titlePt")
    title_es: str = Field(alias="titleEs")
    guide_pt: str = Field(alias="guidePt")
    guide_es: str = Field(alias="guideEs")
    silhouette_key: str = Field(alias="silhouetteKey")

    model_config = {"populate_by_name": True}


class CreditLedgerEntryRead(BaseModel):
    id: str
    entry_type: str = Field(alias="entryType")
    delta_available: int = Field(alias="deltaAvailable")
    delta_reserved: int = Field(alias="deltaReserved")
    balance_available_after: int = Field(alias="balanceAvailableAfter")
    balance_reserved_after: int = Field(alias="balanceReservedAfter")
    description: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class CreditAccountRead(BaseModel):
    id: str
    owner_type: str = Field(alias="ownerType")
    owner_id: str = Field(alias="ownerId")
    available_credits: int = Field(alias="availableCredits")
    reserved_credits: int = Field(alias="reservedCredits")
    is_sandbox: bool = Field(alias="isSandbox")
    recent_ledger: list[CreditLedgerEntryRead] = Field(alias="recentLedger")

    model_config = {"populate_by_name": True}


class DraftCreateRequest(BaseModel):
    vehicle_id: str = Field(alias="vehicleId", min_length=1)
    title: str = Field(min_length=3, max_length=160)
    asking_price_minor: int | None = Field(default=None, alias="askingPriceMinor", ge=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    selected_template_id: str | None = Field(default=None, alias="selectedTemplateId")
    notes: str | None = Field(default=None, max_length=4000)

    model_config = {"populate_by_name": True}


class DraftUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    asking_price_minor: int | None = Field(default=None, alias="askingPriceMinor", ge=0)
    currency_code: CurrencyCode | None = Field(default=None, alias="currencyCode")
    selected_template_id: str | None = Field(default=None, alias="selectedTemplateId")
    notes: str | None = Field(default=None, max_length=4000)
    no_damages_declared: bool | None = Field(default=None, alias="noDamagesDeclared")
    front_tires_condition: TireCondition | None = Field(default=None, alias="frontTiresCondition")
    rear_tires_condition: TireCondition | None = Field(default=None, alias="rearTiresCondition")
    status: str | None = Field(default=None, min_length=2, max_length=40)
    transition_reason: str | None = Field(default=None, alias="transitionReason", max_length=200)

    model_config = {"populate_by_name": True}


class DraftSummaryRead(BaseModel):
    id: str
    vehicle_id: str = Field(alias="vehicleId")
    owner_user_id: str = Field(alias="ownerUserId")
    organization_id: str | None = Field(alias="organizationId")
    title: str
    status: str
    asking_price_minor: int | None = Field(alias="askingPriceMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    selected_template_id: str | None = Field(alias="selectedTemplateId")
    notes: str | None
    no_damages_declared: bool = Field(default=False, alias="noDamagesDeclared")
    front_tires_condition: str | None = Field(default=None, alias="frontTiresCondition")
    rear_tires_condition: str | None = Field(default=None, alias="rearTiresCondition")
    auto_saved_at: str = Field(alias="autoSavedAt")
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")
    expires_at: str = Field(alias="expiresAt")

    model_config = {"populate_by_name": True}


class ExpiredDraftCleanupRead(BaseModel):
    purged_drafts: int = Field(alias="purgedDrafts")
    purged_vehicles: int = Field(alias="purgedVehicles")

    model_config = {"populate_by_name": True}


class DraftDeleteRead(BaseModel):
    deleted_draft_id: str = Field(alias="deletedDraftId")
    deleted_vehicle: bool = Field(alias="deletedVehicle")

    model_config = {"populate_by_name": True}


class UploadSessionCreateRequest(BaseModel):
    draft_id: str = Field(alias="draftId", min_length=1)
    capture_step_code: str = Field(alias="captureStepCode", min_length=2, max_length=60)
    original_filename: str = Field(alias="originalFilename", min_length=1, max_length=180)
    mime_type: Literal["image/jpeg", "image/png", "image/webp"] = Field(alias="mimeType")
    expected_byte_size: int = Field(alias="expectedByteSize", gt=0, le=8_388_608)
    replace_existing: bool = Field(default=False, alias="replaceExisting")
    damage_type: DamageType | None = Field(default=None, alias="damageType")
    damage_notes: str | None = Field(default=None, alias="damageNotes", max_length=300)
    damage_markers: list[DamageMarkerPoint] | None = Field(
        default=None, alias="damageMarkers", max_length=10
    )

    model_config = {"populate_by_name": True}


class UploadSessionRead(BaseModel):
    asset_id: str = Field(alias="assetId")
    draft_id: str = Field(alias="draftId")
    upload_url: str = Field(alias="uploadUrl")
    upload_token: str = Field(alias="uploadToken")
    expires_at: str = Field(alias="expiresAt")
    max_byte_size: int = Field(alias="maxByteSize")

    model_config = {"populate_by_name": True}


class MediaVersionRead(BaseModel):
    id: str
    media_asset_id: str = Field(alias="mediaAssetId")
    version_kind: str = Field(alias="versionKind")
    template_id: str | None = Field(alias="templateId")
    job_id: str | None = Field(alias="jobId")
    storage_scope: str = Field(alias="storageScope")
    mime_type: str = Field(alias="mimeType")
    byte_size: int = Field(alias="byteSize")
    width_px: int = Field(alias="widthPx")
    height_px: int = Field(alias="heightPx")
    is_virtual_environment: bool = Field(alias="isVirtualEnvironment")
    plate_anonymized: bool = Field(alias="plateAnonymized")
    vehicle_preservation_score: int = Field(alias="vehiclePreservationScore")
    approval_status: str = Field(alias="approvalStatus")
    content_url: str = Field(alias="contentUrl")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class MediaAssetRead(BaseModel):
    id: str
    draft_id: str = Field(alias="draftId")
    vehicle_id: str = Field(alias="vehicleId")
    capture_step_code: str = Field(alias="captureStepCode")
    storage_scope: str = Field(alias="storageScope")
    storage_backend: str = Field(alias="storageBackend")
    original_filename: str = Field(alias="originalFilename")
    mime_type: str = Field(alias="mimeType")
    byte_size: int = Field(alias="byteSize")
    width_px: int = Field(alias="widthPx")
    height_px: int = Field(alias="heightPx")
    exif_stripped: bool = Field(alias="exifStripped")
    upload_status: str = Field(alias="uploadStatus")
    moderation_status: str = Field(alias="moderationStatus")
    detected_vehicle_count: int = Field(alias="detectedVehicleCount")
    plate_detected: bool = Field(alias="plateDetected")
    plate_bbox: list[float] | None = Field(default=None, alias="plateBbox")
    damage_type: str | None = Field(default=None, alias="damageType")
    damage_notes: str | None = Field(default=None, alias="damageNotes")
    damage_markers: list[DamageMarkerPoint] = Field(default_factory=list, alias="damageMarkers")
    versions: list[MediaVersionRead]
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class MediaAssetDeleteRead(BaseModel):
    deleted_asset_id: str = Field(alias="deletedAssetId")
    draft_id: str = Field(alias="draftId")
    draft_status: str = Field(alias="draftStatus")

    model_config = {"populate_by_name": True}


class AssetPlateUpdateRequest(BaseModel):
    plate_detected: bool = Field(alias="plateDetected")
    plate_bbox: list[float] | None = Field(default=None, alias="plateBbox")
    auto_approve: bool = Field(default=False, alias="autoApprove")

    model_config = {"populate_by_name": True}


class AssetDamageUpdateRequest(BaseModel):
    damage_type: DamageType = Field(alias="damageType")
    damage_notes: str | None = Field(default=None, alias="damageNotes", max_length=300)
    damage_markers: list[DamageMarkerPoint] | None = Field(
        default=None, alias="damageMarkers", max_length=10
    )

    model_config = {"populate_by_name": True}


class JobQuoteRequest(BaseModel):
    draft_id: str = Field(alias="draftId", min_length=1)
    media_asset_id: str = Field(alias="mediaAssetId", min_length=1)
    job_type: JobType = Field(default="showroom_compose", alias="jobType")
    template_id: str | None = Field(default="tpl-neutral-studio", alias="templateId")

    model_config = {"populate_by_name": True}


class JobQuoteRead(BaseModel):
    job_type: str = Field(alias="jobType")
    template_id: str | None = Field(alias="templateId")
    quoted_credits: int = Field(alias="quotedCredits")
    available_credits: int = Field(alias="availableCredits")
    reserved_credits: int = Field(alias="reservedCredits")
    sufficient: bool
    is_sandbox: bool = Field(alias="isSandbox")
    notice: str

    model_config = {"populate_by_name": True}


class ProcessingJobCreateRequest(BaseModel):
    draft_id: str = Field(alias="draftId", min_length=1)
    media_asset_id: str = Field(alias="mediaAssetId", min_length=1)
    job_type: JobType = Field(default="showroom_compose", alias="jobType")
    template_id: str | None = Field(default="tpl-neutral-studio", alias="templateId")
    idempotency_key: str = Field(alias="idempotencyKey", min_length=4, max_length=120)
    simulate_failure: bool = Field(default=False, alias="simulateFailure")

    model_config = {"populate_by_name": True}


class ProcessingJobRead(BaseModel):
    id: str
    draft_id: str = Field(alias="draftId")
    media_asset_id: str = Field(alias="mediaAssetId")
    job_type: str = Field(alias="jobType")
    status: str
    idempotency_key: str = Field(alias="idempotencyKey")
    template_id: str | None = Field(alias="templateId")
    reservation_id: str | None = Field(alias="reservationId")
    quoted_credits: int = Field(alias="quotedCredits")
    attempts: int
    progress_pct: int = Field(alias="progressPct")
    simulate_failure: bool = Field(alias="simulateFailure")
    error_code: str | None = Field(alias="errorCode")
    error_message_sanitized: str | None = Field(alias="errorMessageSanitized")
    result_version_id: str | None = Field(alias="resultVersionId")
    created_at: str = Field(alias="createdAt")
    completed_at: str | None = Field(alias="completedAt")

    model_config = {"populate_by_name": True}


class MediaApprovalRequest(BaseModel):
    draft_id: str = Field(alias="draftId", min_length=1)
    media_version_ids: list[str] = Field(alias="mediaVersionIds", min_length=1, max_length=32)
    decision: ApprovalDecision
    notes: str | None = Field(default=None, max_length=400)

    model_config = {"populate_by_name": True}


class ApprovalRecordRead(BaseModel):
    id: str
    draft_id: str = Field(alias="draftId")
    media_version_id: str = Field(alias="mediaVersionId")
    decision: str
    notes: str | None
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ModerationCaseRead(BaseModel):
    id: str
    draft_id: str = Field(alias="draftId")
    media_asset_id: str | None = Field(alias="mediaAssetId")
    case_type: str = Field(alias="caseType")
    severity: str
    status: str
    summary: str
    suggested_action: str = Field(alias="suggestedAction")
    review_notes: str | None = Field(alias="reviewNotes")
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class ModerationReviewRequest(BaseModel):
    decision: ModerationReviewDecision
    review_notes: str = Field(alias="reviewNotes", min_length=3, max_length=400)

    model_config = {"populate_by_name": True}


class PresaleRecommendationRead(BaseModel):
    id: str
    report_id: str = Field(alias="reportId")
    category: str
    priority: str
    title: str
    description: str
    evidence_ref: str = Field(alias="evidenceRef")
    service_link_type: str = Field(alias="serviceLinkType")
    is_optional: bool = Field(alias="isOptional")
    status: str
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class PresaleRecommendationUpdateRequest(BaseModel):
    status: RecommendationStatus


class PresaleReportRead(BaseModel):
    id: str
    draft_id: str = Field(alias="draftId")
    version_number: int = Field(alias="versionNumber")
    completeness_score: int = Field(alias="completenessScore")
    photo_coverage_pct: int = Field(alias="photoCoveragePct")
    price_guidance_status: str = Field(alias="priceGuidanceStatus")
    price_min_minor: int | None = Field(alias="priceMinMinor")
    price_max_minor: int | None = Field(alias="priceMaxMinor")
    price_avg_minor: int | None = Field(alias="priceAvgMinor")
    price_median_minor: int | None = Field(alias="priceMedianMinor")
    price_sample_size: int = Field(alias="priceSampleSize")
    price_currency_code: str = Field(alias="priceCurrencyCode")
    price_region_label: str = Field(alias="priceRegionLabel")
    price_observed_at: str = Field(alias="priceObservedAt")
    disclaimer_text: str = Field(alias="disclaimerText")
    recommendations: list[PresaleRecommendationRead]
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class DraftStatusHistoryRead(BaseModel):
    id: str
    from_status: str | None = Field(alias="fromStatus")
    to_status: str = Field(alias="toStatus")
    reason: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class DraftDetailRead(BaseModel):
    draft: DraftSummaryRead
    assets: list[MediaAssetRead]
    jobs: list[ProcessingJobRead]
    moderation_cases: list[ModerationCaseRead] = Field(alias="moderationCases")
    approvals: list[ApprovalRecordRead]
    latest_presale_report: PresaleReportRead | None = Field(alias="latestPresaleReport")
    status_history: list[DraftStatusHistoryRead] = Field(alias="statusHistory")

    model_config = {"populate_by_name": True}
