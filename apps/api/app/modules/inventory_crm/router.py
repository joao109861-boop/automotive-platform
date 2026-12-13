"""Rotas REST /api/v1 para Estoque, Permanência, Vendas, CRM WhatsApp e Store Events."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import (
    ActiveUserContext,
    AuthenticatedSubject,
    get_optional_authenticated_subject,
    require_active_user,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.inventory_crm.repository import InventoryCrmRepository
from app.modules.inventory_crm.schemas import (
    CrmActivityCreateRequest,
    CrmActivityRead,
    CrmContactCreateRequest,
    CrmContactRead,
    CrmLeadCreateRequest,
    CrmLeadRead,
    CrmLeadUpdateRequest,
    CrmOverviewResponse,
    CrmWhatsAppIntentRequest,
    CrmWhatsAppIntentResponse,
    InventoryDashboardResponse,
    InventoryExitRequest,
    InventoryMovementRead,
    InventoryPeriodCreateRequest,
    InventoryPeriodRead,
    InventoryStatusUpdateRequest,
    InventoryTransferRequest,
    InventoryTransferResponse,
    SalesRecordCreateRequest,
    SalesRecordRead,
    StoreEventCreateRequest,
    StoreEventRead,
)

router = APIRouter(tags=["inventory-crm"])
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


@router.get("/inventory/periods", response_model=list[InventoryPeriodRead])
def list_inventory_periods(
    user: ActiveUserDep,
    settings: SettingsDep,
    organization_id: Annotated[str | None, Query(alias="organizationId")] = None,
    branch_id: Annotated[str | None, Query(alias="branchId")] = None,
    stock_status: Annotated[str | None, Query(alias="stockStatus")] = None,
    stock_category: Annotated[str | None, Query(alias="stockCategory")] = None,
    entry_from: Annotated[str | None, Query(alias="entryFrom")] = None,
    entry_to: Annotated[str | None, Query(alias="entryTo")] = None,
    exit_from: Annotated[str | None, Query(alias="exitFrom")] = None,
    exit_to: Annotated[str | None, Query(alias="exitTo")] = None,
    reference_at: Annotated[str | None, Query(alias="referenceAt")] = None,
) -> list[InventoryPeriodRead]:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).list_periods(
                user.user_id,
                organization_id=organization_id,
                branch_id=branch_id,
                stock_status=stock_status,
                stock_category=stock_category,
                entry_from=entry_from,
                entry_to=entry_to,
                exit_from=exit_from,
                exit_to=exit_to,
                reference_at=reference_at,
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/inventory/periods",
    response_model=InventoryPeriodRead,
    status_code=status.HTTP_201_CREATED,
)
def create_inventory_period(
    payload: InventoryPeriodCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> InventoryPeriodRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).create_period(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch("/inventory/periods/{period_id}/status", response_model=InventoryPeriodRead)
def update_inventory_period_status(
    period_id: str,
    payload: InventoryStatusUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> InventoryPeriodRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).update_period_status(
                user.user_id, period_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/inventory/periods/{period_id}/transfer",
    response_model=InventoryTransferResponse,
)
def transfer_inventory_period(
    period_id: str,
    payload: InventoryTransferRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> InventoryTransferResponse:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).transfer_period(user.user_id, period_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/inventory/periods/{period_id}/exit", response_model=InventoryPeriodRead)
def exit_inventory_period(
    period_id: str,
    payload: InventoryExitRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> InventoryPeriodRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).exit_period(user.user_id, period_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get(
    "/inventory/periods/{period_id}/movements",
    response_model=list[InventoryMovementRead],
)
def list_inventory_period_movements(
    period_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> list[InventoryMovementRead]:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).list_period_movements(user.user_id, period_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/inventory/sales",
    response_model=SalesRecordRead,
    status_code=status.HTTP_201_CREATED,
)
def record_inventory_sale(
    payload: SalesRecordCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SalesRecordRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).record_sale(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/inventory/dashboard", response_model=InventoryDashboardResponse)
def get_inventory_dashboard(
    user: ActiveUserDep,
    settings: SettingsDep,
    organization_id: Annotated[str | None, Query(alias="organizationId")] = None,
    branch_id: Annotated[str | None, Query(alias="branchId")] = None,
    stock_category: Annotated[str | None, Query(alias="stockCategory")] = None,
    exit_from: Annotated[str | None, Query(alias="exitFrom")] = None,
    exit_to: Annotated[str | None, Query(alias="exitTo")] = None,
    bucket1: int = Query(default=30, ge=5, le=90),
    bucket2: int = Query(default=60, ge=15, le=180),
    bucket3: int = Query(default=90, ge=30, le=365),
    reference_at: Annotated[str | None, Query(alias="referenceAt")] = None,
) -> InventoryDashboardResponse:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).get_dashboard(
                user.user_id,
                organization_id=organization_id,
                branch_id=branch_id,
                stock_category=stock_category,
                exit_from=exit_from,
                exit_to=exit_to,
                bucket1=bucket1,
                bucket2=bucket2,
                bucket3=bucket3,
                reference_at=reference_at,
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/crm/overview", response_model=CrmOverviewResponse)
def get_crm_overview(
    user: ActiveUserDep,
    settings: SettingsDep,
    organization_id: Annotated[str | None, Query(alias="organizationId")] = None,
    branch_id: Annotated[str | None, Query(alias="branchId")] = None,
    stage: str | None = None,
) -> CrmOverviewResponse:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).get_crm_overview(
                user.user_id,
                organization_id=organization_id,
                branch_id=branch_id,
                stage=stage,
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/crm/contacts", response_model=list[CrmContactRead])
def list_crm_contacts(
    user: ActiveUserDep,
    settings: SettingsDep,
    organization_id: Annotated[str | None, Query(alias="organizationId")] = None,
) -> list[CrmContactRead]:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).list_contacts(
                user.user_id, organization_id=organization_id
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/crm/contacts",
    response_model=CrmContactRead,
    status_code=status.HTTP_201_CREATED,
)
def create_crm_contact(
    payload: CrmContactCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> CrmContactRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).create_contact(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/crm/leads",
    response_model=CrmLeadRead,
    status_code=status.HTTP_201_CREATED,
)
def create_crm_lead(
    payload: CrmLeadCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> CrmLeadRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).create_lead(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch("/crm/leads/{lead_id}", response_model=CrmLeadRead)
def update_crm_lead(
    lead_id: str,
    payload: CrmLeadUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> CrmLeadRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).update_lead(user.user_id, lead_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/crm/leads/{lead_id}/activities",
    response_model=CrmActivityRead,
    status_code=status.HTTP_201_CREATED,
)
def add_crm_lead_activity(
    lead_id: str,
    payload: CrmActivityCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> CrmActivityRead:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).add_lead_activity(user.user_id, lead_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/crm/leads/{lead_id}/whatsapp-intent",
    response_model=CrmWhatsAppIntentResponse,
)
def record_crm_lead_whatsapp_intent(
    lead_id: str,
    payload: CrmWhatsAppIntentRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> CrmWhatsAppIntentResponse:
    with get_db_connection(settings) as conn:
        try:
            return InventoryCrmRepository(conn).record_lead_whatsapp_intent(
                user.user_id, lead_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/analytics/store-events",
    response_model=StoreEventRead,
    status_code=status.HTTP_201_CREATED,
)
def record_store_event(
    payload: StoreEventCreateRequest,
    settings: SettingsDep,
    subject: OptionalSubjectDep,
) -> StoreEventRead:
    with get_db_connection(settings) as conn:
        return InventoryCrmRepository(conn).record_store_event(
            subject.subject if subject else None, payload
        )
