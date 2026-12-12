"""Schemas Pydantic (OpenAPI camelCase) para verificações, troca e eventos (Marco 1)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

CountryCode = Literal["BR", "PY"]
CurrencyCode = Literal["BRL", "PYG", "USD"]
OtpChannel = Literal["email_otp", "phone_otp"]
PersonalDocKind = Literal["government_id_front", "government_id_back", "selfie_with_id"]
AllowedEventType = Literal[
    "view",
    "favorite",
    "share",
    "compare",
    "whatsapp_click",
    "offer_submitted",
    "financing_simulated",
    "listing_closed",
]

ALLOWED_PERSONAL_DOC_KINDS: tuple[str, ...] = (
    "government_id_front",
    "government_id_back",
    "selfie_with_id",
)


class ContactProfileRead(BaseModel):
    user_id: str = Field(alias="userId")
    phone_e164: str | None = Field(alias="phoneE164")
    city: str | None = None
    country_code: str = Field(alias="countryCode")
    email_confirmed_at: str | None = Field(alias="emailConfirmedAt")
    phone_confirmed_at: str | None = Field(alias="phoneConfirmedAt")
    canonical_profile_code: str = Field(alias="canonicalProfileCode")

    model_config = {"populate_by_name": True}


class ContactProfileUpsertRequest(BaseModel):
    phone_e164: str | None = Field(default=None, alias="phoneE164", max_length=32)
    city: str | None = Field(default=None, max_length=100)
    country_code: CountryCode = Field(default="BR", alias="countryCode")

    model_config = {"populate_by_name": True}


class VerificationRecordRead(BaseModel):
    id: str
    channel_or_kind: str = Field(alias="channelOrKind")
    target_value: str | None = Field(alias="targetValue")
    status: str
    sandbox_code_preview: str | None = Field(default=None, alias="sandboxCodePreview")
    review_reason: str | None = Field(default=None, alias="reviewReason")
    expires_at: str | None = Field(default=None, alias="expiresAt")
    verified_at: str | None = Field(default=None, alias="verifiedAt")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class VerificationBadgeRead(BaseModel):
    id: str
    subject_type: str = Field(alias="subjectType")
    subject_id: str = Field(alias="subjectId")
    badge_code: str = Field(alias="badgeCode")
    status: str
    granted_at: str = Field(alias="grantedAt")

    model_config = {"populate_by_name": True}


class VerificationsSummaryResponse(BaseModel):
    contact: ContactProfileRead
    verifications: list[VerificationRecordRead]
    badges: list[VerificationBadgeRead]
    can_submit_formal_offer: bool = Field(alias="canSubmitFormalOffer")
    business_doc_verification_removed: bool = Field(
        default=True, alias="businessDocVerificationRemoved"
    )

    model_config = {"populate_by_name": True}


class OtpRequestPayload(BaseModel):
    channel: OtpChannel
    target_value: str | None = Field(default=None, alias="targetValue", max_length=120)

    model_config = {"populate_by_name": True}


class OtpConfirmPayload(BaseModel):
    verification_id: str = Field(alias="verificationId", min_length=1)
    code: str = Field(min_length=4, max_length=12)

    model_config = {"populate_by_name": True}


class PersonalIdentitySubmitRequest(BaseModel):
    document_kind: str = Field(alias="documentKind", min_length=2, max_length=60)
    document_number_masked: str = Field(alias="documentNumberMasked", min_length=3, max_length=40)
    storage_key: str = Field(alias="storageKey", min_length=3, max_length=200)
    mime_type: str = Field(default="image/png", alias="mimeType", max_length=60)
    sha256_hex: str = Field(default="sandbox-sha256", alias="sha256Hex", max_length=128)

    model_config = {"populate_by_name": True}


class AdminVerificationReviewRequest(BaseModel):
    decision: Literal["approved", "rejected", "revoked"]
    reason: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class PendingIdentityVerificationItem(BaseModel):
    id: str
    user_id: str = Field(alias="userId")
    user_name: str = Field(alias="userName")
    user_email: str = Field(alias="userEmail")
    target_value: str | None = Field(alias="targetValue")
    status: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class TradeInCreateRequest(BaseModel):
    vehicle_id: str | None = Field(default=None, alias="vehicleId")
    title: str = Field(min_length=3, max_length=120)
    make_model_summary: str = Field(alias="makeModelSummary", min_length=2, max_length=120)
    model_year: int = Field(alias="modelYear", ge=1950, le=2035)
    odometer_km: int | None = Field(default=None, alias="odometerKm", ge=0)
    condition_notes: str = Field(alias="conditionNotes", min_length=3, max_length=600)
    estimated_value_minor: int | None = Field(default=None, alias="estimatedValueMinor", gt=0)
    currency_code: CurrencyCode = Field(default="BRL", alias="currencyCode")
    photo_urls: list[str] = Field(default_factory=list, alias="photoUrls", max_length=10)

    model_config = {"populate_by_name": True}


class TradeInRead(BaseModel):
    id: str
    user_id: str = Field(alias="userId")
    vehicle_id: str | None = Field(alias="vehicleId")
    title: str
    make_model_summary: str = Field(alias="makeModelSummary")
    model_year: int = Field(alias="modelYear")
    odometer_km: int | None = Field(alias="odometerKm")
    condition_notes: str = Field(alias="conditionNotes")
    estimated_value_minor: int | None = Field(alias="estimatedValueMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    photo_urls: list[str] = Field(alias="photoUrls")
    status: str
    consumes_public_listing_quota: bool = Field(
        default=False, alias="consumesPublicListingQuota"
    )
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ListingEventCreateRequest(BaseModel):
    listing_id: str = Field(alias="listingId", min_length=1)
    event_type: AllowedEventType = Field(alias="eventType")
    source_channel: str = Field(default="web", alias="sourceChannel", max_length=40)
    visitor_fingerprint: str | None = Field(
        default=None, alias="visitorFingerprint", max_length=120
    )
    metadata: dict[str, str | int | bool | None] = Field(default_factory=dict)

    model_config = {"populate_by_name": True}


class ListingEventRead(BaseModel):
    id: str
    listing_id: str = Field(alias="listingId")
    event_type: str = Field(alias="eventType")
    recorded: bool
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class ListingAnalyticsSummaryRead(BaseModel):
    listing_id: str = Field(alias="listingId")
    counts_by_type: dict[str, int] = Field(alias="countsByType")
    total_events: int = Field(alias="totalEvents")

    model_config = {"populate_by_name": True}
