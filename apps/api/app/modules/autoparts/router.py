"""Rotas REST /api/v1 para AutoParts Connect (Etapa 09)."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import (
    ActiveUserContext,
    AuthenticatedSubject,
    get_optional_authenticated_subject,
    require_active_user,
)
from app.modules.autoparts.repository import AutoPartsRepository
from app.modules.autoparts.schemas import (
    PartsCategoryRead,
    PartsQuoteCreateRequest,
    PartsQuoteRead,
    PartsQuoteSelectResponse,
    PartsRequestCreateRequest,
    PartsRequestRead,
    PartsSalesReportCreateRequest,
    PartsSalesReportRead,
    PartsSearchRequest,
    PartsSearchResponse,
    PartsSupplierCreateRequest,
    PartsSupplierDashboardRead,
    PartsSupplierRead,
    SupplierProductCreateRequest,
    SupplierProductRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["autoparts"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
ActiveUserDep = Annotated[ActiveUserContext, Depends(require_active_user)]
OptionalSubjectDep = Annotated[
    AuthenticatedSubject | None, Depends(get_optional_authenticated_subject)
]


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


@router.get("/parts/categories", response_model=list[PartsCategoryRead])
def list_parts_categories(settings: SettingsDep) -> list[PartsCategoryRead]:
    with get_db_connection(settings) as conn:
        return AutoPartsRepository(conn).list_categories()


@router.post("/parts/search", response_model=PartsSearchResponse)
def search_autoparts(
    payload: PartsSearchRequest,
    settings: SettingsDep,
    subject: OptionalSubjectDep,
) -> PartsSearchResponse:
    with get_db_connection(settings) as conn:
        return AutoPartsRepository(conn).search_parts(
            payload,
            user_id=subject.subject if subject else None,
            ai_paid_calls_enabled=settings.ai_paid_calls_enabled,
        )


@router.get("/parts/suppliers", response_model=list[PartsSupplierRead])
def list_parts_suppliers(
    settings: SettingsDep,
    country_code: Annotated[str | None, Query(alias="countryCode")] = None,
    city: str | None = None,
    category_code: Annotated[str | None, Query(alias="categoryCode")] = None,
) -> list[PartsSupplierRead]:
    with get_db_connection(settings) as conn:
        return AutoPartsRepository(conn).list_suppliers(
            country_code=country_code, city=city, category_code=category_code
        )


@router.post(
    "/parts/suppliers",
    response_model=PartsSupplierRead,
    status_code=status.HTTP_201_CREATED,
)
def register_parts_supplier(
    payload: PartsSupplierCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> PartsSupplierRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).register_supplier(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/parts/suppliers/{supplier_id}/products",
    response_model=SupplierProductRead,
    status_code=status.HTTP_201_CREATED,
)
def add_supplier_product(
    supplier_id: str,
    payload: SupplierProductCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SupplierProductRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).add_supplier_product(
                supplier_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/parts/requests",
    response_model=PartsRequestRead,
    status_code=status.HTTP_201_CREATED,
)
def create_parts_request(
    payload: PartsRequestCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> PartsRequestRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).create_parts_request(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/parts/requests", response_model=list[PartsRequestRead])
def list_parts_requests(
    user: ActiveUserDep,
    settings: SettingsDep,
    scope: Literal["mine", "supplier"] = "mine",
) -> list[PartsRequestRead]:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).list_parts_requests(user.user_id, scope=scope)
        except PermissionDeniedError as exc:
            raise _map_error(exc) from exc


@router.post(
    "/parts/requests/{request_id}/quotes",
    response_model=PartsQuoteRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_parts_quote(
    request_id: str,
    payload: PartsQuoteCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> PartsQuoteRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).submit_parts_quote(
                request_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/parts/quotes/{quote_id}/select", response_model=PartsQuoteSelectResponse)
def select_parts_quote(
    quote_id: str, user: ActiveUserDep, settings: SettingsDep
) -> PartsQuoteSelectResponse:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).select_parts_quote(quote_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/parts/sales-reports",
    response_model=PartsSalesReportRead,
    status_code=status.HTTP_201_CREATED,
)
def report_parts_sale(
    payload: PartsSalesReportCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> PartsSalesReportRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).create_sales_report(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get("/parts/dashboard", response_model=PartsSupplierDashboardRead)
def get_parts_supplier_dashboard(
    user: ActiveUserDep, settings: SettingsDep
) -> PartsSupplierDashboardRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoPartsRepository(conn).get_supplier_dashboard(user.user_id)
        except PermissionDeniedError as exc:
            raise _map_error(exc) from exc
