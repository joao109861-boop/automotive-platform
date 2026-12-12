"""Rotas REST /api/v1 para AutoPassport, Minha Garagem e Oficinas (Etapa 08)."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import ActiveUserContext, require_active_user
from app.modules.garage_service.repository import GarageServiceRepository
from app.modules.garage_service.schemas import (
    AppointmentCompleteRequest,
    AppointmentCreateRequest,
    AppointmentRead,
    MaintenancePlanRead,
    MaintenanceRecordCreateRequest,
    MaintenanceRecordRead,
    OdometerRecordCreateRequest,
    OdometerRecordRead,
    OwnershipTransferRequest,
    OwnershipTransferResponse,
    PassportRead,
    ServiceQuoteCreateRequest,
    ServiceQuoteRead,
    ServiceRequestCreateRequest,
    ServiceRequestRead,
    WorkshopCreateRequest,
    WorkshopRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["garage_service"])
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


@router.get("/passport/vehicles/{vehicle_id}", response_model=PassportRead)
def get_vehicle_passport(
    vehicle_id: str, user: ActiveUserDep, settings: SettingsDep
) -> PassportRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).get_vehicle_passport(vehicle_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/passport/vehicles/{vehicle_id}/odometer",
    response_model=OdometerRecordRead,
    status_code=status.HTTP_201_CREATED,
)
def record_vehicle_odometer(
    vehicle_id: str,
    payload: OdometerRecordCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OdometerRecordRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).record_odometer(
                vehicle_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post("/passport/vehicles/{vehicle_id}/transfer", response_model=OwnershipTransferResponse)
def transfer_vehicle_ownership(
    vehicle_id: str,
    payload: OwnershipTransferRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OwnershipTransferResponse:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).transfer_vehicle_ownership(
                vehicle_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/garage/vehicles/{vehicle_id}/maintenance-plan", response_model=MaintenancePlanRead)
def get_vehicle_maintenance_plan(
    vehicle_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
    monthly_km: Annotated[int, Query(alias="monthlyKm", ge=100, le=20000)] = 1200,
    severe_usage: Annotated[bool, Query(alias="severeUsage")] = False,
) -> MaintenancePlanRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).get_maintenance_plan(
                vehicle_id,
                user.user_id,
                monthly_km=monthly_km,
                severe_usage=severe_usage,
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/garage/vehicles/{vehicle_id}/maintenance-records",
    response_model=MaintenanceRecordRead,
    status_code=status.HTTP_201_CREATED,
)
def record_vehicle_maintenance(
    vehicle_id: str,
    payload: MaintenanceRecordCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> MaintenanceRecordRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).create_maintenance_record(
                vehicle_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get("/workshops", response_model=list[WorkshopRead])
def list_workshops(
    settings: SettingsDep,
    country_code: Annotated[str | None, Query(alias="countryCode")] = None,
    city: str | None = None,
    category: str | None = None,
) -> list[WorkshopRead]:
    with get_db_connection(settings) as conn:
        return GarageServiceRepository(conn).list_workshops(
            country_code=country_code, city=city, category=category
        )


@router.post("/workshops", response_model=WorkshopRead, status_code=status.HTTP_201_CREATED)
def register_workshop(
    payload: WorkshopCreateRequest, user: ActiveUserDep, settings: SettingsDep
) -> WorkshopRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).create_workshop(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/service-requests",
    response_model=ServiceRequestRead,
    status_code=status.HTTP_201_CREATED,
)
def create_service_request(
    payload: ServiceRequestCreateRequest, user: ActiveUserDep, settings: SettingsDep
) -> ServiceRequestRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).create_service_request(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get("/service-requests", response_model=list[ServiceRequestRead])
def list_service_requests(
    user: ActiveUserDep,
    settings: SettingsDep,
    scope: Literal["mine", "workshop"] = "mine",
) -> list[ServiceRequestRead]:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).list_service_requests(user.user_id, scope=scope)
        except PermissionDeniedError as exc:
            raise _map_error(exc) from exc


@router.get("/service-requests/{request_id}", response_model=ServiceRequestRead)
def get_service_request_detail(
    request_id: str, user: ActiveUserDep, settings: SettingsDep
) -> ServiceRequestRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).get_service_request_detail(
                request_id, user.user_id
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/service-requests/{request_id}/quotes",
    response_model=ServiceQuoteRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_service_quote(
    request_id: str,
    payload: ServiceQuoteCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ServiceQuoteRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).submit_service_quote(
                request_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/appointments",
    response_model=AppointmentRead,
    status_code=status.HTTP_201_CREATED,
)
def schedule_service_appointment(
    payload: AppointmentCreateRequest, user: ActiveUserDep, settings: SettingsDep
) -> AppointmentRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).create_appointment(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/appointments", response_model=list[AppointmentRead])
def list_service_appointments(
    user: ActiveUserDep, settings: SettingsDep
) -> list[AppointmentRead]:
    with get_db_connection(settings) as conn:
        return GarageServiceRepository(conn).list_appointments(user.user_id)


@router.post("/appointments/{appointment_id}/complete", response_model=AppointmentRead)
def complete_service_appointment(
    appointment_id: str,
    payload: AppointmentCompleteRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AppointmentRead:
    with get_db_connection(settings) as conn:
        try:
            return GarageServiceRepository(conn).complete_appointment(
                appointment_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc
