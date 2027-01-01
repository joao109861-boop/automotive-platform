"""Rotas REST /api/v1 para AutoPassport (Fase 3): auditoria admin, inspeções e contestações."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import ActiveUserContext, require_active_user
from app.modules.autopassport.repository import AutoPassportRepository
from app.modules.autopassport.schemas import (
    AdminAutoPassportOverviewRead,
    AdminVehicleLookupRequest,
    AdminVehicleTimelineRead,
    AutoPassportEligibilityRead,
    DisputeCreateRequest,
    DisputeRead,
    DisputeResolveRequest,
    IdentityAuditRead,
    IdentityAuditReviewRequest,
    InspectionCreateRequest,
    InspectionRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["autopassport"])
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


@router.get("/admin/autopassport/overview", response_model=AdminAutoPassportOverviewRead)
def get_admin_autopassport_overview(
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminAutoPassportOverviewRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPassportRepository(conn).get_admin_overview(user.user_id)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post("/admin/autopassport/lookup", response_model=AdminVehicleTimelineRead)
def lookup_admin_autopassport_vehicle(
    payload: AdminVehicleLookupRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminVehicleTimelineRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPassportRepository(conn).admin_lookup_vehicle(user.user_id, payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post(
    "/admin/autopassport/identity-audits/{audit_id}/review",
    response_model=IdentityAuditRead,
)
def review_identity_audit(
    audit_id: str,
    payload: IdentityAuditReviewRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> IdentityAuditRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPassportRepository(conn).review_identity_audit(
                user.user_id, audit_id, payload
            )
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post(
    "/admin/autopassport/disputes/{dispute_id}/resolve",
    response_model=DisputeRead,
)
def resolve_autopassport_dispute(
    dispute_id: str,
    payload: DisputeResolveRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DisputeRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPassportRepository(conn).resolve_dispute(
                user.user_id, dispute_id, payload
            )
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post(
    "/autopassport/disputes",
    response_model=DisputeRead,
    status_code=status.HTTP_201_CREATED,
)
def create_autopassport_dispute(
    payload: DisputeCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DisputeRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPassportRepository(conn).create_dispute(user.user_id, payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post(
    "/autopassport/inspections",
    response_model=InspectionRead,
    status_code=status.HTTP_201_CREATED,
)
def record_autopassport_inspection(
    payload: InspectionCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> InspectionRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPassportRepository(conn).record_inspection(user.user_id, payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.get(
    "/autopassport/vehicles/{vehicle_id}/eligibility",
    response_model=AutoPassportEligibilityRead,
)
def get_vehicle_autoreport_eligibility(
    vehicle_id: str,
    _user: ActiveUserDep,
    settings: SettingsDep,
) -> AutoPassportEligibilityRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPassportRepository(conn).get_eligibility(vehicle_id)
        except Exception as exc:
            raise _map_error(exc) from exc
