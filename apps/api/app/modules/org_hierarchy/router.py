"""Rotas REST /api/v1 para Hierarquia, RBAC, Geoapify/Filiais e Verificação Física."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import ActiveUserContext, require_active_user
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.org_hierarchy.repository import (
    OrgHierarchyRepository,
    geocode_address,
    reverse_geocode_coords,
)
from app.modules.org_hierarchy.schemas import (
    BranchLocationRead,
    BranchLocationUpsertRequest,
    BranchPhysicalVerificationRead,
    BranchPhysicalVerificationReviewRequest,
    BranchPhysicalVerificationSubmitRequest,
    EffectivePermissionsPreviewRequest,
    EffectivePermissionsPreviewResponse,
    GeocodeCandidateRead,
    HierarchyLinkUpdateRequest,
    OrgAuditLogRead,
    OrgCustomRoleCreateRequest,
    OrgCustomRoleRead,
    OrgCustomRoleUpdateRequest,
    OrgHierarchyOverviewResponse,
    OrgMemberAddByEmailRequest,
    OrgMemberDetailRead,
    OrgMemberUpdateRequest,
)

router = APIRouter(tags=["org-hierarchy"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
ActiveUserDep = Annotated[ActiveUserContext, Depends(require_active_user)]


def _map_error(exc: Exception) -> HTTPException:
    if isinstance(exc, PermissionDeniedError):
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "forbidden", "message": str(exc)},
        )
    if isinstance(exc, ResourceNotFoundError):
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "not_found", "message": str(exc)},
        )
    if isinstance(exc, BusinessRuleError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "business_rule_violation", "message": str(exc)},
        )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail={"code": "internal_error", "message": "Unexpected error"},
    )


@router.get("/geo/geocode", response_model=list[GeocodeCandidateRead])
def geo_geocode(
    settings: SettingsDep,
    q: str = Query(default="", max_length=200),
    country: str | None = Query(default=None),
) -> list[GeocodeCandidateRead]:
    return geocode_address(q, country, settings)


@router.get("/geo/reverse", response_model=GeocodeCandidateRead)
def geo_reverse(
    settings: SettingsDep,
    lat: float = Query(ge=-90.0, le=90.0),
    lng: float = Query(ge=-180.0, le=180.0),
) -> GeocodeCandidateRead:
    return reverse_geocode_coords(lat, lng, settings)


@router.get(
    "/organizations/{org_id}/hierarchy/overview",
    response_model=OrgHierarchyOverviewResponse,
)
def get_org_hierarchy_overview(
    org_id: str, user: ActiveUserDep, settings: SettingsDep
) -> OrgHierarchyOverviewResponse:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).get_overview(org_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/roles",
    response_model=OrgCustomRoleRead,
    status_code=status.HTTP_201_CREATED,
)
def create_org_custom_role(
    org_id: str,
    payload: OrgCustomRoleCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrgCustomRoleRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).create_role(org_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch("/organizations/{org_id}/roles/{role_id}", response_model=OrgCustomRoleRead)
def update_org_custom_role(
    org_id: str,
    role_id: str,
    payload: OrgCustomRoleUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrgCustomRoleRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).update_role(org_id, role_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.delete("/organizations/{org_id}/roles/{role_id}", response_model=OrgCustomRoleRead)
def deactivate_org_custom_role(
    org_id: str, role_id: str, user: ActiveUserDep, settings: SettingsDep
) -> OrgCustomRoleRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).deactivate_role(org_id, role_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/hierarchy/preview-effective-permissions",
    response_model=EffectivePermissionsPreviewResponse,
)
def preview_org_effective_permissions(
    org_id: str,
    payload: EffectivePermissionsPreviewRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> EffectivePermissionsPreviewResponse:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).preview_effective_permissions(
                org_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/hierarchy/members",
    response_model=OrgMemberDetailRead,
    status_code=status.HTTP_201_CREATED,
)
def add_org_member_by_email(
    org_id: str,
    payload: OrgMemberAddByEmailRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrgMemberDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).add_member_by_email(org_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch(
    "/organizations/{org_id}/hierarchy/members/{membership_id}",
    response_model=OrgMemberDetailRead,
)
def update_org_member(
    org_id: str,
    membership_id: str,
    payload: OrgMemberUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrgMemberDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).update_member(
                org_id, membership_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.delete(
    "/organizations/{org_id}/hierarchy/members/{membership_id}",
    response_model=OrgMemberDetailRead,
)
def revoke_org_member(
    org_id: str, membership_id: str, user: ActiveUserDep, settings: SettingsDep
) -> OrgMemberDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).revoke_member(org_id, membership_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.put("/organizations/{org_id}/hierarchy/links", response_model=OrgMemberDetailRead)
def update_org_hierarchy_link(
    org_id: str,
    payload: HierarchyLinkUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrgMemberDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).set_hierarchy_link(org_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/organizations/{org_id}/audit-logs", response_model=list[OrgAuditLogRead])
def list_org_audit_logs(
    org_id: str, user: ActiveUserDep, settings: SettingsDep
) -> list[OrgAuditLogRead]:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).list_org_audit_logs(org_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get(
    "/organizations/{org_id}/branches/{branch_id}/location",
    response_model=BranchLocationRead | None,
)
def get_branch_location(
    org_id: str, branch_id: str, user: ActiveUserDep, settings: SettingsDep
) -> BranchLocationRead | None:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).get_branch_location(
                org_id, branch_id, user.user_id
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.put(
    "/organizations/{org_id}/branches/{branch_id}/location",
    response_model=BranchLocationRead,
)
def upsert_branch_location(
    org_id: str,
    branch_id: str,
    payload: BranchLocationUpsertRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> BranchLocationRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).upsert_branch_location(
                org_id, branch_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/branches/{branch_id}/physical-verification",
    response_model=BranchPhysicalVerificationRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_branch_physical_verification(
    org_id: str,
    branch_id: str,
    payload: BranchPhysicalVerificationSubmitRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> BranchPhysicalVerificationRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).submit_physical_verification(
                org_id, branch_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/admin/physical-verifications", response_model=list[BranchPhysicalVerificationRead])
def list_admin_physical_verifications(
    user: ActiveUserDep,
    settings: SettingsDep,
    status_filter: Annotated[
        Literal["all", "pending", "in_review", "approved", "rejected", "revoked"],
        Query(alias="status"),
    ] = "all",
) -> list[BranchPhysicalVerificationRead]:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).list_admin_physical_verifications(
                user.user_id, status_filter
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/admin/physical-verifications/{verification_id}/review",
    response_model=BranchPhysicalVerificationRead,
)
def review_admin_physical_verification(
    verification_id: str,
    payload: BranchPhysicalVerificationReviewRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> BranchPhysicalVerificationRead:
    with get_db_connection(settings) as conn:
        try:
            return OrgHierarchyRepository(conn).review_physical_verification(
                verification_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc
