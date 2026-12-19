"""Rotas REST /api/v1 de identidade, perfis exclusivos, organizações e RBAC."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import ActiveUserContext, require_active_user
from app.modules.identity.repository import (
    BusinessRuleError,
    IdentityRepository,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.identity.schemas import (
    AdminPinSetupRequest,
    AdminPinVerifyRequest,
    AdminSecurityStatusRead,
    AdminUserPlanAssignRequest,
    AdminUserProfileUpdateRequest,
    AdminUserSummaryRead,
    AdminUserSuspendRequest,
    AreaSummaryResponse,
    BranchCreateRequest,
    BranchRead,
    ConsentCreateRequest,
    ConsentRead,
    IdentityMeResponse,
    MemberAddRequest,
    MemberRead,
    OrganizationCreateRequest,
    OrganizationRead,
    OrganizationUpdateRequest,
    OrganizationVerificationRequest,
    ProfileActivateRequest,
    ProfileRead,
    ProfileType,
    UserSummaryRead,
)

router = APIRouter(tags=["identity"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
ActiveUserDep = Annotated[ActiveUserContext, Depends(require_active_user)]


def _handle_domain_error(exc: Exception) -> HTTPException:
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


@router.get("/identity/me", response_model=IdentityMeResponse)
def get_my_identity(user: ActiveUserDep, settings: SettingsDep) -> IdentityMeResponse:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        repo.ensure_default_buyer_profile(user.user_id, user.name)
        return IdentityMeResponse(
            user=UserSummaryRead(
                id=user.user_id,
                name=user.name,
                email=user.email,
                email_verified=user.email_verified,
            ),
            profiles=repo.list_profiles(user.user_id),
            organizations=repo.list_user_organizations(user.user_id),
            entitlements=repo.list_user_entitlements(user.user_id),
            consents=repo.list_consents(user.user_id),
        )


@router.post("/identity/profiles", response_model=ProfileRead, status_code=status.HTTP_201_CREATED)
def activate_profile(
    payload: ProfileActivateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ProfileRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.activate_profile(user.user_id, user.name, payload)
        except (PermissionDeniedError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/identity/consents", response_model=ConsentRead, status_code=status.HTTP_201_CREATED)
def record_consent(
    payload: ConsentCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ConsentRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        return repo.record_consent(user.user_id, payload)


@router.post("/organizations", response_model=OrganizationRead, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrganizationRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        return repo.create_organization(user.user_id, payload)


@router.get("/organizations/{org_id}", response_model=OrganizationRead)
def get_organization(
    org_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrganizationRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.get_organization_for_member(user.user_id, org_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _handle_domain_error(exc) from exc


@router.patch("/organizations/{org_id}", response_model=OrganizationRead)
def update_organization(
    org_id: str,
    payload: OrganizationUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrganizationRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.update_organization(user.user_id, org_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _handle_domain_error(exc) from exc


@router.get("/organizations/{org_id}/branches", response_model=list[BranchRead])
def list_branches(org_id: str, user: ActiveUserDep, settings: SettingsDep) -> list[BranchRead]:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.list_branches(user.user_id, org_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post(
    "/organizations/{org_id}/branches",
    response_model=BranchRead,
    status_code=status.HTTP_201_CREATED,
)
def create_branch(
    org_id: str,
    payload: BranchCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> BranchRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.create_branch(user.user_id, org_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _handle_domain_error(exc) from exc


@router.get("/organizations/{org_id}/members", response_model=list[MemberRead])
def list_members(org_id: str, user: ActiveUserDep, settings: SettingsDep) -> list[MemberRead]:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.list_members(user.user_id, org_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post(
    "/organizations/{org_id}/members",
    response_model=MemberRead,
    status_code=status.HTTP_201_CREATED,
)
def add_member(
    org_id: str,
    payload: MemberAddRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> MemberRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.add_member(user.user_id, org_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _handle_domain_error(exc) from exc


@router.get("/areas/{profile_type}/summary", response_model=AreaSummaryResponse)
def get_area_summary(
    profile_type: ProfileType,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AreaSummaryResponse:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        repo.ensure_default_buyer_profile(user.user_id, user.name)
        try:
            return repo.get_area_summary(user.user_id, profile_type)
        except PermissionDeniedError as exc:
            raise _handle_domain_error(exc) from exc


@router.get("/admin/organizations", response_model=list[OrganizationRead])
def admin_list_organizations(
    user: ActiveUserDep, settings: SettingsDep
) -> list[OrganizationRead]:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.list_organizations_admin(user.user_id)
        except PermissionDeniedError as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/admin/organizations/{org_id}/verification", response_model=OrganizationRead)
def admin_verify_organization(
    org_id: str,
    payload: OrganizationVerificationRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrganizationRead:
    with get_db_connection(settings) as conn:
        repo = IdentityRepository(conn)
        try:
            return repo.verify_organization_admin(user.user_id, org_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc


@router.get("/admin/security/status", response_model=AdminSecurityStatusRead)
def admin_security_status(
    user: ActiveUserDep, settings: SettingsDep
) -> AdminSecurityStatusRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).get_admin_security_status(user.user_id)
        except PermissionDeniedError as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/admin/security/pin/setup", response_model=AdminSecurityStatusRead)
def admin_setup_pin(
    payload: AdminPinSetupRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminSecurityStatusRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).setup_admin_pin(user.user_id, payload)
        except (PermissionDeniedError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/admin/security/verify-pin", response_model=AdminSecurityStatusRead)
def admin_verify_pin(
    payload: AdminPinVerifyRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminSecurityStatusRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).verify_admin_pin(user.user_id, payload.pin)
        except (PermissionDeniedError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/admin/security/verify-passkey", response_model=AdminSecurityStatusRead)
def admin_verify_passkey(
    user: ActiveUserDep, settings: SettingsDep
) -> AdminSecurityStatusRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).mark_admin_passkey_elevated(user.user_id)
        except (PermissionDeniedError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/admin/security/lock", response_model=AdminSecurityStatusRead)
def admin_lock_session(
    user: ActiveUserDep, settings: SettingsDep
) -> AdminSecurityStatusRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).lock_admin_session(user.user_id)
        except PermissionDeniedError as exc:
            raise _handle_domain_error(exc) from exc


@router.get("/admin/users", response_model=list[AdminUserSummaryRead])
def admin_list_users(
    user: ActiveUserDep,
    settings: SettingsDep,
    q: Annotated[str | None, Query()] = None,
    profile_type: Annotated[str | None, Query(alias="profileType")] = None,
) -> list[AdminUserSummaryRead]:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).admin_list_users(
                user.user_id, q=q, profile_type=profile_type
            )
        except PermissionDeniedError as exc:
            raise _handle_domain_error(exc) from exc


@router.patch("/admin/users/{target_user_id}/profiles", response_model=AdminUserSummaryRead)
def admin_update_user_profile(
    target_user_id: str,
    payload: AdminUserProfileUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminUserSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).admin_update_user_profile(
                user.user_id, target_user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/admin/users/{target_user_id}/suspend", response_model=AdminUserSummaryRead)
def admin_suspend_user(
    target_user_id: str,
    payload: AdminUserSuspendRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminUserSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).admin_set_user_suspended(
                user.user_id, target_user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc


@router.post("/admin/users/{target_user_id}/plan", response_model=AdminUserSummaryRead)
def admin_assign_user_plan(
    target_user_id: str,
    payload: AdminUserPlanAssignRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminUserSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return IdentityRepository(conn).admin_assign_user_plan(
                user.user_id, target_user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _handle_domain_error(exc) from exc
