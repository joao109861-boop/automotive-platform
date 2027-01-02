"""Rotas REST /api/v1 do módulo AutoReport (Fase 4)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import ActiveUserContext, get_jwt_verifier, require_active_user
from app.modules.autoreport.repository import AutoReportRepository, RateLimitExceededError
from app.modules.autoreport.schemas import (
    AvailabilityCheckRead,
    AvailabilityCheckRequest,
    GenerateReportRequest,
    ReportAuthenticityRead,
    ReportDetailRead,
    ReportLibraryItemRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["autoreport"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
ActiveUserDep = Annotated[ActiveUserContext, Depends(require_active_user)]


def _map_error(exc: Exception) -> HTTPException:
    if isinstance(exc, RateLimitExceededError):
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"code": "rate_limit_exceeded", "message": str(exc)},
        )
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


def _client_key_from_request(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if fwd:
        return fwd
    return request.client.host if request.client else "unknown"


@router.post("/autoreport/availability", response_model=AvailabilityCheckRead)
def check_autoreport_availability(
    payload: AvailabilityCheckRequest,
    request: Request,
    settings: SettingsDep,
    authorization: Annotated[str | None, Header()] = None,
) -> AvailabilityCheckRead:
    actor_user_id: str | None = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if token:
            try:
                verifier = get_jwt_verifier(settings)
                subject = verifier.verify(token)
                actor_user_id = subject.user_id
            except Exception:
                actor_user_id = None
    with get_db_connection(settings) as conn:
        try:
            return AutoReportRepository(conn).check_availability(
                payload,
                actor_user_id=actor_user_id,
                client_key=_client_key_from_request(request),
            )
        except (RateLimitExceededError, BusinessRuleError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/autoreport/generate",
    response_model=ReportDetailRead,
    status_code=status.HTTP_201_CREATED,
)
def generate_autoreport(
    payload: GenerateReportRequest,
    request: Request,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ReportDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoReportRepository(conn).generate_report(
                user.user_id,
                payload,
                client_key=_client_key_from_request(request),
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/autoreport/my-reports", response_model=list[ReportLibraryItemRead])
def list_my_autoreports(
    user: ActiveUserDep,
    settings: SettingsDep,
    q: Annotated[str | None, Query(max_length=80)] = None,
    access_type: Annotated[str | None, Query(alias="accessType", max_length=40)] = None,
) -> list[ReportLibraryItemRead]:
    with get_db_connection(settings) as conn:
        return AutoReportRepository(conn).list_my_reports(
            user.user_id,
            query=q,
            access_type=access_type,
        )


@router.get("/autoreport/reports/{report_id}", response_model=ReportDetailRead)
def get_autoreport_detail(
    report_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ReportDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoReportRepository(conn).get_report_detail(user.user_id, report_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get("/autoreport/reports/{report_id}/pdf")
def download_autoreport_pdf(
    report_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> Response:
    with get_db_connection(settings) as conn:
        try:
            pdf_bytes, filename = AutoReportRepository(conn).read_report_pdf(
                user.user_id, report_id
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc
    safe_name = filename.replace('"', "").replace("\r", "").replace("\n", "")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/autoreport/reports/{report_id}/photos/{media_version_id}")
def get_autoreport_photo(
    report_id: str,
    media_version_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> Response:
    with get_db_connection(settings) as conn:
        try:
            data, mime_type = AutoReportRepository(conn).read_report_photo(
                user.user_id, report_id, media_version_id
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc
    return Response(
        content=data,
        media_type=mime_type,
        headers={
            "Cache-Control": "private, max-age=60",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get(
    "/autoreport/verify/{authenticity_token}",
    response_model=ReportAuthenticityRead,
)
def verify_autoreport_authenticity(
    authenticity_token: str,
    settings: SettingsDep,
) -> ReportAuthenticityRead:
    with get_db_connection(settings) as conn:
        return AutoReportRepository(conn).verify_authenticity(authenticity_token)
