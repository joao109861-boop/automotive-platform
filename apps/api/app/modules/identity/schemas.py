"""Schemas Pydantic v2 do módulo de identidade, organizações e áreas exclusivas."""

from typing import Literal

from pydantic import BaseModel, Field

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
    created_at: str = Field(alias="createdAt")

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
    responsible_name: str | None = Field(default=None, alias="responsibleName", max_length=120)

    model_config = {"populate_by_name": True}


class OrganizationUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    legal_name: str | None = Field(default=None, alias="legalName", max_length=180)
    tax_id: str | None = Field(default=None, alias="taxId", max_length=32)
    commercial_address: str | None = Field(default=None, alias="commercialAddress", max_length=240)
    responsible_name: str | None = Field(default=None, alias="responsibleName", max_length=120)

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
    responsible_name: str | None = Field(default=None, alias="responsibleName")
    my_role: MembershipRoleId | None = Field(default=None, alias="myRole")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class BranchCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    country_code: CountryCode = Field(alias="countryCode")
    city: str = Field(min_length=2, max_length=100)
    commercial_address: str | None = Field(default=None, alias="commercialAddress", max_length=240)
    is_headquarters: bool = Field(default=False, alias="isHeadquarters")

    model_config = {"populate_by_name": True}


class BranchRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    name: str
    country_code: CountryCode = Field(alias="countryCode")
    city: str
    commercial_address: str | None = Field(default=None, alias="commercialAddress")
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
