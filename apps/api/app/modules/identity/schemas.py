"""Schemas Pydantic v2 do módulo de identidade, organizações e áreas exclusivas."""

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

VALID_WEEKDAYS = frozenset({"mon", "tue", "wed", "thu", "fri", "sat", "sun"})
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

OpeningHoursMap = dict[str, list[list[str]]]


def validate_opening_hours_map(value: OpeningHoursMap | None) -> OpeningHoursMap | None:
    if value is None:
        return None
    normalized: OpeningHoursMap = {}
    for day, intervals in value.items():
        day_key = day.strip().lower()
        if day_key not in VALID_WEEKDAYS:
            raise ValueError(f"Dia inválido em openingHours: {day!r}")
        if len(intervals) > 3:
            raise ValueError(f"Máximo de 3 intervalos por dia ({day_key}).")
        day_list: list[list[str]] = []
        for interval in intervals:
            if not isinstance(interval, list) or len(interval) != 2:
                raise ValueError(f"Intervalo inválido em {day_key}: esperado [início, fim].")
            start, end = str(interval[0]).strip(), str(interval[1]).strip()
            if not _TIME_RE.match(start) or not _TIME_RE.match(end):
                raise ValueError(f"Horário inválido em {day_key}: use formato HH:MM.")
            if start >= end:
                raise ValueError(f"Horário de abertura deve ser anterior ao fechamento em {day_key}.")
            day_list.append([start, end])
        if day_list:
            normalized[day_key] = day_list
    return normalized

CountryCode = Literal["BR", "PY"]
LocaleCode = Literal["pt-BR", "es-PY"]

ProfileType = Literal[
    "buyer",
    "private_seller",
    "independent_pro",
    "dealer",
    "workshop",
    "parts_supplier",
    "insurance_broker",
    "admin",
]

SelfActivatableProfileType = Literal[
    "buyer",
    "private_seller",
    "independent_pro",
    "dealer",
    "workshop",
    "parts_supplier",
    "insurance_broker",
]

OrganizationType = Literal[
    "dealer",
    "workshop",
    "parts_supplier",
    "insurance_broker",
]

VerificationStatus = Literal["unverified", "pending_review", "verified", "rejected"]
MembershipRoleId = Literal["owner", "manager", "member"]
ConsentType = Literal[
    "terms_of_use",
    "privacy_policy",
    "marketing_email",
    "whatsapp_notifications",
]


class ProfileRead(BaseModel):
    id: str
    user_id: str = Field(alias="userId")
    profile_type: ProfileType = Field(alias="profileType")
    status: str
    display_name: str = Field(alias="displayName")
    country_code: CountryCode = Field(alias="countryCode")
    preferred_locale: LocaleCode = Field(alias="preferredLocale")
    region_label: str | None = Field(default=None, alias="regionLabel")
    specialties: list[str] = Field(default_factory=list)
    slug: str | None = None
    trade_description: str | None = Field(default=None, alias="tradeDescription")
    logo_url: str | None = Field(default=None, alias="logoUrl")
    banner_url: str | None = Field(default=None, alias="bannerUrl")
    facade_url: str | None = Field(default=None, alias="facadeUrl")
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp")
    commercial_phone: str | None = Field(default=None, alias="commercialPhone")
    commercial_email: str | None = Field(default=None, alias="commercialEmail")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class VirtualStoreUpdateRequest(BaseModel):
    display_name: str | None = Field(
        default=None, alias="displayName", min_length=2, max_length=120
    )
    slug: str | None = Field(default=None, max_length=80)
    region_label: str | None = Field(default=None, alias="regionLabel", max_length=120)
    trade_description: str | None = Field(default=None, alias="tradeDescription", max_length=1200)
    specialties: list[str] | None = Field(default=None, max_length=12)
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp", max_length=32)
    commercial_phone: str | None = Field(default=None, alias="commercialPhone", max_length=32)
    commercial_email: str | None = Field(default=None, alias="commercialEmail", max_length=160)

    model_config = {"populate_by_name": True}


class ProfileActivateRequest(BaseModel):
    profile_type: str = Field(alias="profileType")
    display_name: str | None = Field(
        default=None, alias="displayName", min_length=2, max_length=120
    )
    country_code: CountryCode = Field(default="BR", alias="countryCode")
    preferred_locale: LocaleCode = Field(default="pt-BR", alias="preferredLocale")
    region_label: str | None = Field(default=None, alias="regionLabel", max_length=120)
    specialties: list[str] = Field(default_factory=list, max_length=12)

    model_config = {"populate_by_name": True}


class ConsentCreateRequest(BaseModel):
    consent_type: ConsentType = Field(alias="consentType")
    granted: bool
    policy_version: str = Field(default="2026-12-v1", alias="policyVersion", max_length=40)
    country_code: CountryCode = Field(default="BR", alias="countryCode")

    model_config = {"populate_by_name": True}


class ConsentRead(BaseModel):
    id: str
    consent_type: ConsentType = Field(alias="consentType")
    granted: bool
    policy_version: str = Field(alias="policyVersion")
    country_code: CountryCode = Field(alias="countryCode")
    recorded_at: str = Field(alias="recordedAt")

    model_config = {"populate_by_name": True}


class EntitlementRead(BaseModel):
    id: str
    subject_type: Literal["user", "organization"] = Field(alias="subjectType")
    subject_id: str = Field(alias="subjectId")
    module_key: str = Field(alias="moduleKey")
    status: str
    source: str
    expires_at: str | None = Field(default=None, alias="expiresAt")

    model_config = {"populate_by_name": True}


class OrganizationCreateRequest(BaseModel):
    org_type: OrganizationType = Field(alias="orgType")
    name: str = Field(min_length=2, max_length=120)
    country_code: CountryCode = Field(alias="countryCode")
    legal_name: str | None = Field(default=None, alias="legalName", max_length=180)
    tax_id: str | None = Field(default=None, alias="taxId", max_length=32)
    commercial_address: str | None = Field(default=None, alias="commercialAddress", max_length=240)
    state_code: str | None = Field(default=None, alias="stateCode", max_length=40)
    city: str | None = Field(default=None, max_length=100)
    responsible_name: str | None = Field(default=None, alias="responsibleName", max_length=120)

    model_config = {"populate_by_name": True}


class OrganizationUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    legal_name: str | None = Field(default=None, alias="legalName", max_length=180)
    tax_id: str | None = Field(default=None, alias="taxId", max_length=32)
    commercial_address: str | None = Field(default=None, alias="commercialAddress", max_length=240)
    state_code: str | None = Field(default=None, alias="stateCode", max_length=40)
    city: str | None = Field(default=None, max_length=100)
    responsible_name: str | None = Field(default=None, alias="responsibleName", max_length=120)
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp", max_length=32)
    commercial_phone: str | None = Field(default=None, alias="commercialPhone", max_length=32)
    commercial_email: str | None = Field(default=None, alias="commercialEmail", max_length=160)
    trade_description: str | None = Field(default=None, alias="tradeDescription", max_length=1200)
    opening_hours: OpeningHoursMap | None = Field(default=None, alias="openingHours")
    logo_url: str | None = Field(default=None, alias="logoUrl", max_length=400)
    banner_url: str | None = Field(default=None, alias="bannerUrl", max_length=400)

    @field_validator("opening_hours")
    @classmethod
    def _validate_hours(cls, v: OpeningHoursMap | None) -> OpeningHoursMap | None:
        return validate_opening_hours_map(v)

    model_config = {"populate_by_name": True}


class OrganizationRead(BaseModel):
    id: str
    slug: str
    org_type: OrganizationType = Field(alias="orgType")
    name: str
    legal_name: str | None = Field(default=None, alias="legalName")
    tax_id: str | None = Field(default=None, alias="taxId")
    country_code: CountryCode = Field(alias="countryCode")
    verification_status: VerificationStatus = Field(alias="verificationStatus")
    commercial_address: str | None = Field(default=None, alias="commercialAddress")
    state_code: str | None = Field(default=None, alias="stateCode")
    city: str | None = None
    responsible_name: str | None = Field(default=None, alias="responsibleName")
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp")
    commercial_phone: str | None = Field(default=None, alias="commercialPhone")
    commercial_email: str | None = Field(default=None, alias="commercialEmail")
    trade_description: str | None = Field(default=None, alias="tradeDescription")
    opening_hours: OpeningHoursMap | None = Field(default=None, alias="openingHours")
    logo_url: str | None = Field(default=None, alias="logoUrl")
    banner_url: str | None = Field(default=None, alias="bannerUrl")
    my_role: MembershipRoleId | None = Field(default=None, alias="myRole")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class BranchCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    country_code: CountryCode = Field(alias="countryCode")
    city: str = Field(min_length=2, max_length=100)
    commercial_address: str | None = Field(default=None, alias="commercialAddress", max_length=240)
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp", max_length=32)
    commercial_phone: str | None = Field(default=None, alias="commercialPhone", max_length=32)
    commercial_email: str | None = Field(default=None, alias="commercialEmail", max_length=160)
    opening_hours: OpeningHoursMap | None = Field(default=None, alias="openingHours")
    is_headquarters: bool = Field(default=False, alias="isHeadquarters")

    @field_validator("opening_hours")
    @classmethod
    def _validate_hours(cls, v: OpeningHoursMap | None) -> OpeningHoursMap | None:
        return validate_opening_hours_map(v)

    model_config = {"populate_by_name": True}


class BranchUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    commercial_address: str | None = Field(default=None, alias="commercialAddress", max_length=240)
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp", max_length=32)
    commercial_phone: str | None = Field(default=None, alias="commercialPhone", max_length=32)
    commercial_email: str | None = Field(default=None, alias="commercialEmail", max_length=160)
    opening_hours: OpeningHoursMap | None = Field(default=None, alias="openingHours")
    is_headquarters: bool | None = Field(default=None, alias="isHeadquarters")

    @field_validator("opening_hours")
    @classmethod
    def _validate_hours(cls, v: OpeningHoursMap | None) -> OpeningHoursMap | None:
        return validate_opening_hours_map(v)

    model_config = {"populate_by_name": True}


class BranchRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    name: str
    country_code: CountryCode = Field(alias="countryCode")
    city: str
    commercial_address: str | None = Field(default=None, alias="commercialAddress")
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp")
    commercial_phone: str | None = Field(default=None, alias="commercialPhone")
    commercial_email: str | None = Field(default=None, alias="commercialEmail")
    opening_hours: OpeningHoursMap | None = Field(default=None, alias="openingHours")
    is_headquarters: bool = Field(alias="isHeadquarters")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class MemberAddRequest(BaseModel):
    email: str = Field(min_length=3, max_length=180)
    role_id: MembershipRoleId = Field(default="member", alias="roleId")
    branch_id: str | None = Field(default=None, alias="branchId")

    model_config = {"populate_by_name": True}


class MemberRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    user_id: str = Field(alias="userId")
    user_name: str = Field(alias="userName")
    user_email: str = Field(alias="userEmail")
    role_id: str = Field(alias="roleId")
    branch_id: str | None = Field(default=None, alias="branchId")
    status: str

    model_config = {"populate_by_name": True}


class UserSummaryRead(BaseModel):
    id: str
    name: str
    email: str
    email_verified: bool = Field(alias="emailVerified")

    model_config = {"populate_by_name": True}


class IdentityMeResponse(BaseModel):
    user: UserSummaryRead
    profiles: list[ProfileRead]
    organizations: list[OrganizationRead]
    entitlements: list[EntitlementRead]
    consents: list[ConsentRead]


class AreaSummaryResponse(BaseModel):
    profile_type: ProfileType = Field(alias="profileType")
    profile: ProfileRead
    required_module: str = Field(alias="requiredModule")
    entitlement_status: str = Field(alias="entitlementStatus")
    allowed_permissions: list[str] = Field(alias="allowedPermissions")
    organizations: list[OrganizationRead] = Field(default_factory=list)
    branches: list[BranchRead] = Field(default_factory=list)

    model_config = {"populate_by_name": True}


class OrganizationVerificationRequest(BaseModel):
    verification_status: Literal["verified", "rejected", "pending_review"] = Field(
        alias="verificationStatus"
    )
    reason: str | None = Field(default=None, max_length=240)

    model_config = {"populate_by_name": True}


class AdminSecurityStatusRead(BaseModel):
    has_pin: bool = Field(alias="hasPin")
    has_passkey: bool = Field(alias="hasPasskey")
    is_elevated: bool = Field(alias="isElevated")
    elevated_until: str | None = Field(default=None, alias="elevatedUntil")
    failed_attempts: int = Field(alias="failedAttempts")
    locked_until: str | None = Field(default=None, alias="lockedUntil")
    last_method: str | None = Field(default=None, alias="lastMethod")

    model_config = {"populate_by_name": True}


class AdminPinSetupRequest(BaseModel):
    pin: str = Field(pattern=r"^\d{4}$")
    current_pin: str | None = Field(default=None, alias="currentPin", pattern=r"^\d{4}$")

    model_config = {"populate_by_name": True}


class AdminPinVerifyRequest(BaseModel):
    pin: str = Field(pattern=r"^\d{4}$")

    model_config = {"populate_by_name": True}


class AdminUserProfileItemRead(BaseModel):
    profile_type: str = Field(alias="profileType")
    status: str
    country_code: str = Field(alias="countryCode")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class AdminUserSummaryRead(BaseModel):
    id: str
    name: str
    email: str
    email_verified: bool = Field(alias="emailVerified")
    created_at: str = Field(alias="createdAt")
    profiles: list[AdminUserProfileItemRead]
    active_plan_code: str | None = Field(default=None, alias="activePlanCode")
    passkey_count: int = Field(default=0, alias="passkeyCount")
    is_suspended: bool = Field(default=False, alias="isSuspended")

    model_config = {"populate_by_name": True}


class AdminUserProfileUpdateRequest(BaseModel):
    profile_type: ProfileType = Field(alias="profileType")
    status: Literal["active", "suspended", "revoked"]

    model_config = {"populate_by_name": True}


class AdminUserSuspendRequest(BaseModel):
    suspended: bool
    reason: str | None = Field(default=None, max_length=300)

    model_config = {"populate_by_name": True}


class AdminUserPlanAssignRequest(BaseModel):
    plan_code: str = Field(alias="planCode", min_length=2, max_length=60)
    duration_days: int = Field(default=30, alias="durationDays", ge=1, le=3650)

    model_config = {"populate_by_name": True}
