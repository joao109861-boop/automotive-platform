"""Schemas Pydantic (OpenAPI camelCase) para Hierarquia, RBAC, Mapas e Verificação Física."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ScopeType = Literal["organization", "branch"]
GeocodeSource = Literal["geoapify", "manual_pin", "sandbox_geocode"]
PhysicalVerificationStatus = Literal["pending", "in_review", "approved", "rejected", "revoked"]


class OrgPermissionItemRead(BaseModel):
    key: str
    label_pt: str = Field(alias="labelPt")
    label_es: str = Field(alias="labelEs")

    model_config = {"populate_by_name": True}


class OrgCustomRoleRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    code: str
    name: str
    description: str
    is_system: bool = Field(alias="isSystem")
    is_active: bool = Field(alias="isActive")
    rank_level: int = Field(alias="rankLevel")
    permissions: list[str]
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class OrgCustomRoleCreateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=48, pattern=r"^[a-z0-9_]+$")
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=240)
    rank_level: int = Field(default=50, ge=10, le=95, alias="rankLevel")
    permissions: list[str] = Field(min_length=1)

    model_config = {"populate_by_name": True}


class OrgCustomRoleUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=240)
    is_active: bool | None = Field(default=None, alias="isActive")
    rank_level: int | None = Field(default=None, ge=10, le=95, alias="rankLevel")
    permissions: list[str] | None = Field(default=None)

    model_config = {"populate_by_name": True}


class BranchLocationRead(BaseModel):
    branch_id: str = Field(alias="branchId")
    latitude: float
    longitude: float
    formatted_address: str = Field(alias="formattedAddress")
    city: str
    state_region: str | None = Field(alias="stateRegion")
    postal_code: str | None = Field(alias="postalCode")
    country_code: str = Field(alias="countryCode")
    geocode_source: GeocodeSource = Field(alias="geocodeSource")
    pin_confirmed: bool = Field(alias="pinConfirmed")
    pin_confirmed_at: str | None = Field(alias="pinConfirmedAt")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class BranchLocationUpsertRequest(BaseModel):
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    formatted_address: str = Field(alias="formattedAddress", min_length=4, max_length=300)
    city: str = Field(min_length=2, max_length=100)
    state_region: str | None = Field(default=None, alias="stateRegion", max_length=80)
    postal_code: str | None = Field(default=None, alias="postalCode", max_length=32)
    country_code: Literal["BR", "PY"] = Field(default="BR", alias="countryCode")
    geocode_source: GeocodeSource = Field(default="manual_pin", alias="geocodeSource")
    pin_confirmed: bool = Field(alias="pinConfirmed")

    model_config = {"populate_by_name": True}


class BranchPhysicalVerificationRead(BaseModel):
    id: str
    branch_id: str = Field(alias="branchId")
    branch_name: str = Field(alias="branchName")
    organization_id: str = Field(alias="organizationId")
    organization_name: str = Field(alias="organizationName")
    city: str
    country_code: str = Field(alias="countryCode")
    submitted_by_user_id: str = Field(alias="submittedByUserId")
    responsible_user_id: str = Field(alias="responsibleUserId")
    responsible_name: str = Field(alias="responsibleName")
    responsible_identity_verified: bool = Field(alias="responsibleIdentityVerified")
    responsible_contact_verified: bool = Field(alias="responsibleContactVerified")
    status: PhysicalVerificationStatus
    facade_photo_key: str | None = Field(alias="facadePhotoKey")
    address_evidence_key: str | None = Field(alias="addressEvidenceKey")
    notes: str | None
    location_pin_confirmed: bool = Field(alias="locationPinConfirmed")
    latitude: float | None = None
    longitude: float | None = None
    formatted_address: str | None = Field(default=None, alias="formattedAddress")
    review_reason: str | None = Field(alias="reviewReason")
    reviewed_at: str | None = Field(alias="reviewedAt")
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class BranchPhysicalVerificationSubmitRequest(BaseModel):
    responsible_user_id: str | None = Field(default=None, alias="responsibleUserId")
    facade_photo_key: str | None = Field(default=None, alias="facadePhotoKey", max_length=300)
    address_evidence_key: str | None = Field(
        default=None, alias="addressEvidenceKey", max_length=300
    )
    notes: str | None = Field(default=None, max_length=500)
    document_kind: str | None = Field(default=None, alias="documentKind", max_length=80)

    model_config = {"populate_by_name": True}


class BranchPhysicalVerificationReviewRequest(BaseModel):
    status: Literal["in_review", "approved", "rejected", "revoked"]
    reason: str | None = Field(default=None, max_length=400)


class OrgBranchSummaryRead(BaseModel):
    id: str
    organization_id: str = Field(alias="organizationId")
    name: str
    country_code: str = Field(alias="countryCode")
    city: str
    commercial_address: str | None = Field(alias="commercialAddress")
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp")
    commercial_phone: str | None = Field(default=None, alias="commercialPhone")
    commercial_email: str | None = Field(default=None, alias="commercialEmail")
    opening_hours: dict[str, list[list[str]]] | None = Field(default=None, alias="openingHours")
    is_headquarters: bool = Field(alias="isHeadquarters")
    location: BranchLocationRead | None = None
    physical_store_verified: bool = Field(alias="physicalStoreVerified")
    latest_physical_verification: BranchPhysicalVerificationRead | None = Field(
        default=None, alias="latestPhysicalVerification"
    )

    model_config = {"populate_by_name": True}


class OrgMemberDetailRead(BaseModel):
    membership_id: str = Field(alias="membershipId")
    user_id: str = Field(alias="userId")
    user_name: str = Field(alias="userName")
    user_email: str = Field(alias="userEmail")
    status: str
    legacy_role_id: str = Field(alias="legacyRoleId")
    org_role_ids: list[str] = Field(alias="orgRoleIds")
    org_role_names: list[str] = Field(alias="orgRoleNames")
    scope_type: ScopeType = Field(alias="scopeType")
    branch_ids: list[str] = Field(alias="branchIds")
    supervisor_membership_id: str | None = Field(alias="supervisorMembershipId")
    effective_permissions: list[str] = Field(alias="effectivePermissions")
    created_at: str = Field(alias="createdAt")
    updated_at: str = Field(alias="updatedAt")

    model_config = {"populate_by_name": True}


class OrgMemberAddByEmailRequest(BaseModel):
    email: str = Field(min_length=4, max_length=160)
    org_role_ids: list[str] = Field(alias="orgRoleIds", min_length=1)
    scope_type: ScopeType = Field(default="organization", alias="scopeType")
    branch_ids: list[str] = Field(default_factory=list, alias="branchIds")
    supervisor_membership_id: str | None = Field(default=None, alias="supervisorMembershipId")

    model_config = {"populate_by_name": True}


class OrgMemberUpdateRequest(BaseModel):
    org_role_ids: list[str] | None = Field(default=None, alias="orgRoleIds")
    scope_type: ScopeType | None = Field(default=None, alias="scopeType")
    branch_ids: list[str] | None = Field(default=None, alias="branchIds")
    supervisor_membership_id: str | None = Field(default=None, alias="supervisorMembershipId")
    clear_supervisor: bool = Field(default=False, alias="clearSupervisor")
    status: Literal["active", "suspended"] | None = None

    model_config = {"populate_by_name": True}


class HierarchyLinkUpdateRequest(BaseModel):
    subordinate_membership_id: str = Field(alias="subordinateMembershipId", min_length=1)
    supervisor_membership_id: str | None = Field(default=None, alias="supervisorMembershipId")

    model_config = {"populate_by_name": True}


class EffectivePermissionsPreviewRequest(BaseModel):
    role_ids: list[str] = Field(alias="roleIds", default_factory=list)
    scope_type: ScopeType = Field(default="organization", alias="scopeType")
    branch_ids: list[str] = Field(default_factory=list, alias="branchIds")

    model_config = {"populate_by_name": True}


class EffectivePermissionsPreviewResponse(BaseModel):
    permissions: list[str]
    scope_type: ScopeType = Field(alias="scopeType")
    branch_ids: list[str] = Field(alias="branchIds")
    escalation_blocked: bool = Field(alias="escalationBlocked")
    blocked_permissions: list[str] = Field(alias="blockedPermissions")

    model_config = {"populate_by_name": True}


class OrgAuditLogRead(BaseModel):
    id: str
    actor_user_id: str | None = Field(alias="actorUserId")
    action: str
    resource_type: str = Field(alias="resourceType")
    resource_id: str = Field(alias="resourceId")
    metadata: dict[str, Any] | None = None
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class OrgOrganizationRead(BaseModel):
    id: str
    name: str
    slug: str
    org_type: str = Field(alias="orgType")
    country_code: str = Field(alias="countryCode")
    state_code: str | None = Field(default=None, alias="stateCode")
    city: str | None = None
    legal_name: str | None = Field(default=None, alias="legalName")
    tax_id: str | None = Field(default=None, alias="taxId")
    responsible_name: str | None = Field(default=None, alias="responsibleName")
    verification_status: str = Field(alias="verificationStatus")
    commercial_address: str | None = Field(alias="commercialAddress")
    commercial_whatsapp: str | None = Field(default=None, alias="commercialWhatsapp")
    commercial_phone: str | None = Field(default=None, alias="commercialPhone")
    commercial_email: str | None = Field(default=None, alias="commercialEmail")
    trade_description: str | None = Field(default=None, alias="tradeDescription")
    opening_hours: dict[str, list[list[str]]] | None = Field(default=None, alias="openingHours")
    logo_url: str | None = Field(default=None, alias="logoUrl")
    banner_url: str | None = Field(default=None, alias="bannerUrl")

    model_config = {"populate_by_name": True}


class OrgHierarchyOverviewResponse(BaseModel):
    organization: OrgOrganizationRead
    actor_membership_id: str = Field(alias="actorMembershipId")
    actor_permissions: list[str] = Field(alias="actorPermissions")
    permission_catalog: list[OrgPermissionItemRead] = Field(alias="permissionCatalog")
    roles: list[OrgCustomRoleRead]
    members: list[OrgMemberDetailRead]
    branches: list[OrgBranchSummaryRead]
    audit_logs: list[OrgAuditLogRead] = Field(alias="auditLogs")

    model_config = {"populate_by_name": True}


class GeocodeCandidateRead(BaseModel):
    latitude: float
    longitude: float
    formatted_address: str = Field(alias="formattedAddress")
    city: str
    state_region: str | None = Field(alias="stateRegion")
    postal_code: str | None = Field(alias="postalCode")
    country_code: str = Field(alias="countryCode")
    source: GeocodeSource

    model_config = {"populate_by_name": True}
