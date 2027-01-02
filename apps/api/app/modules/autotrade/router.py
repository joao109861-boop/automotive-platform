"""Rotas REST /api/v1 do módulo AutoTrade Intelligence (Fase 6)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import ActiveUserContext, require_active_user
from app.modules.autotrade.repository import AutoTradeRepository
from app.modules.autotrade.schemas import (
    AutoTradeDeleteRead,
    AutoTradeEvaluateRequest,
    AutoTradeEvaluationRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["autotrade"])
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


@router.post(
    "/autotrade/evaluate",
    response_model=AutoTradeEvaluationRead,
    status_code=status.HTTP_201_CREATED,
)
def evaluate_autotrade_acquisition(
    payload: AutoTradeEvaluateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AutoTradeEvaluationRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoTradeRepository(conn, settings=settings).evaluate(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get(
    "/autotrade/evaluations",
    response_model=list[AutoTradeEvaluationRead],
)
def list_autotrade_evaluations(
    user: ActiveUserDep,
    settings: SettingsDep,
    organization_id: Annotated[str | None, Query(alias="organizationId")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> list[AutoTradeEvaluationRead]:
    with get_db_connection(settings) as conn:
        try:
            return AutoTradeRepository(conn, settings=settings).list_evaluations(
                user.user_id,
                organization_id=organization_id,
                limit=limit,
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.delete(
    "/autotrade/evaluations/{evaluation_id}",
    response_model=AutoTradeDeleteRead,
)
def delete_autotrade_evaluation(
    evaluation_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AutoTradeDeleteRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoTradeRepository(conn, settings=settings).delete_evaluation(
                user.user_id, evaluation_id
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc
