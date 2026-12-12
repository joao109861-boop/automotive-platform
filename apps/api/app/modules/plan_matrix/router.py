"""Rotas REST /api/v1 para Matriz Editável de Planos × Funcionalidades."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import ActiveUserContext, require_active_user
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.plan_matrix.repository import PlanMatrixRepository
from app.modules.plan_matrix.schemas import (
    AdminMatrixCellRead,
    AdminPlanFeatureCellUpdateRequest,
    AdminPlanMatrixResponse,
    PlanFeatureVersionRead,
    PublicPlanMatrixResponse,
)

router = APIRouter(tags=["plan-matrix"])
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


@router.get("/plans/matrix/public", response_model=PublicPlanMatrixResponse)
def get_public_plan_matrix(
    settings: SettingsDep,
    profile: str | None = Query(default=None),
    category: str | None = Query(default=None),
) -> PublicPlanMatrixResponse:
    with get_db_connection(settings) as conn:
        return PlanMatrixRepository(conn).get_public_matrix(
            profile=profile, category=category
        )


@router.get("/admin/plans/matrix", response_model=AdminPlanMatrixResponse)
def get_admin_plan_matrix(
    user: ActiveUserDep,
    settings: SettingsDep,
    profile: str | None = Query(default=None),
    category: str | None = Query(default=None),
    plan_code: Annotated[str | None, Query(alias="planCode")] = None,
) -> AdminPlanMatrixResponse:
    with get_db_connection(settings) as conn:
        try:
            return PlanMatrixRepository(conn).get_admin_matrix(
                user.user_id, profile=profile, category=category, plan_code=plan_code
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.put(
    "/admin/plans/matrix/{plan_code}/{feature_key}",
    response_model=AdminMatrixCellRead,
)
def update_admin_plan_matrix_cell(
    plan_code: str,
    feature_key: str,
    payload: AdminPlanFeatureCellUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AdminMatrixCellRead:
    with get_db_connection(settings) as conn:
        try:
            return PlanMatrixRepository(conn).update_admin_cell(
                user.user_id, plan_code, feature_key, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/admin/plans/matrix/versions", response_model=list[PlanFeatureVersionRead])
def list_admin_plan_matrix_versions(
    user: ActiveUserDep,
    settings: SettingsDep,
    limit: int = Query(default=30, ge=1, le=200),
) -> list[PlanFeatureVersionRead]:
    with get_db_connection(settings) as conn:
        try:
            return PlanMatrixRepository(conn).list_versions(user.user_id, limit=limit)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc
