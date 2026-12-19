"""Rotas REST /api/v1 para Vehicle Master (Catálogo Técnico e Unidades Físicas)."""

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
from app.modules.vehicle_master.repository import (
    DuplicateIdentifierError,
    VehicleMasterRepository,
)
from app.modules.vehicle_master.schemas import (
    ConfigurationDetailRead,
    ConfigurationSummaryRead,
    FixtureImportResult,
    MakeRead,
    MarketRead,
    SpecificationOverrideRequest,
    VehicleCreateRequest,
    VehicleIdentifierUpdateRequest,
    VehicleRead,
)

router = APIRouter(tags=["vehicle-master"])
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
    if isinstance(exc, DuplicateIdentifierError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "duplicate_identifier", "message": str(exc)},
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


@router.get("/catalog/markets", response_model=list[MarketRead])
def list_catalog_markets(settings: SettingsDep) -> list[MarketRead]:
    with get_db_connection(settings) as conn:
        return VehicleMasterRepository(conn).list_markets()


@router.get("/catalog/makes", response_model=list[MakeRead])
def list_catalog_makes(settings: SettingsDep) -> list[MakeRead]:
    with get_db_connection(settings) as conn:
        return VehicleMasterRepository(conn).list_makes()


@router.get("/catalog/configurations", response_model=list[ConfigurationSummaryRead])
def list_catalog_configurations(
    settings: SettingsDep,
    market_code: Annotated[str | None, Query(alias="marketCode")] = None,
    make_slug: Annotated[str | None, Query(alias="makeSlug")] = None,
    model_year: Annotated[int | None, Query(alias="modelYear")] = None,
    fuel_type: Annotated[str | None, Query(alias="fuelType")] = None,
    q: str | None = None,
) -> list[ConfigurationSummaryRead]:
    with get_db_connection(settings) as conn:
        return VehicleMasterRepository(conn).list_configurations(
            market_code=market_code,
            make_slug=make_slug,
            model_year=model_year,
            fuel_type=fuel_type,
            query=q,
        )


@router.get("/catalog/configurations/{config_id}", response_model=ConfigurationDetailRead)
def get_catalog_configuration(config_id: str, settings: SettingsDep) -> ConfigurationDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return VehicleMasterRepository(conn).get_configuration_detail(config_id)
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.post("/admin/catalog/import-fixture", response_model=FixtureImportResult)
def admin_import_catalog_fixture(
    user: ActiveUserDep, settings: SettingsDep
) -> FixtureImportResult:
    with get_db_connection(settings) as conn:
        try:
            IdentityRepository(conn)._require_admin(user.user_id)
            return VehicleMasterRepository(conn).import_authorized_fixture()
        except PermissionDeniedError as exc:
            raise _map_error(exc) from exc


@router.post(
    "/admin/catalog/configurations/{config_id}/specifications",
    response_model=ConfigurationDetailRead,
)
def admin_override_specification(
    config_id: str,
    payload: SpecificationOverrideRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ConfigurationDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return VehicleMasterRepository(conn).upsert_editorial_specification(
                user.user_id, config_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post("/vehicles", response_model=VehicleRead, status_code=status.HTTP_201_CREATED)
def register_physical_vehicle(
    payload: VehicleCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> VehicleRead:
    with get_db_connection(settings) as conn:
        try:
            return VehicleMasterRepository(conn).create_vehicle(user.user_id, payload)
        except (
            PermissionDeniedError,
            ResourceNotFoundError,
            DuplicateIdentifierError,
            BusinessRuleError,
        ) as exc:
            raise _map_error(exc) from exc


@router.get("/vehicles", response_model=list[VehicleRead])
def list_my_physical_vehicles(user: ActiveUserDep, settings: SettingsDep) -> list[VehicleRead]:
    with get_db_connection(settings) as conn:
        return VehicleMasterRepository(conn).list_vehicles_for_user(user.user_id)


@router.get("/vehicles/{vehicle_id}", response_model=VehicleRead)
def get_physical_vehicle(
    vehicle_id: str, user: ActiveUserDep, settings: SettingsDep
) -> VehicleRead:
    with get_db_connection(settings) as conn:
        try:
            return VehicleMasterRepository(conn).get_vehicle_for_user(user.user_id, vehicle_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.patch("/vehicles/{vehicle_id}/identifier", response_model=VehicleRead)
def update_physical_vehicle_identifier(
    vehicle_id: str,
    payload: VehicleIdentifierUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> VehicleRead:
    with get_db_connection(settings) as conn:
        try:
            return VehicleMasterRepository(conn).set_vehicle_identifier(
                user.user_id, vehicle_id, payload
            )
        except (
            PermissionDeniedError,
            ResourceNotFoundError,
            DuplicateIdentifierError,
            BusinessRuleError,
        ) as exc:
            raise _map_error(exc) from exc
