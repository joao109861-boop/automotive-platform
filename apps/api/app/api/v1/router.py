"""Rotas REST /api/v1 da Etapa 01 — Fundação Tecnológica."""

from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import AuthenticatedSubject, require_authenticated_subject
from app.modules.autoparts.router import router as autoparts_router
from app.modules.autopassport.router import router as autopassport_router
from app.modules.autoreport.router import router as autoreport_router
from app.modules.autostudio.router import router as autostudio_router
from app.modules.autotrade.router import router as autotrade_router
from app.modules.commercial.router import router as commercial_router
from app.modules.garage_service.router import router as garage_service_router
from app.modules.identity.router import router as identity_router
from app.modules.intelligence_radar.router import router as intelligence_radar_router
from app.modules.inventory_crm.router import router as inventory_crm_router
from app.modules.marketplace.router import router as marketplace_router
from app.modules.org_hierarchy.router import router as org_hierarchy_router
from app.modules.plan_matrix.router import router as plan_matrix_router
from app.modules.qr_sellers.router import router as qr_sellers_router
from app.modules.vehicle_master.router import router as vehicle_master_router
from app.modules.verifications.router import router as verifications_router
from app.repositories.foundation_probe_repository import (
    ForeignKeyViolationError,
    FoundationProbeRepository,
)
from app.schemas.foundation import (
    FoundationBatchCreate,
    FoundationBatchRead,
    FoundationBatchWithRecords,
    FoundationRecordCreate,
    FoundationRecordRead,
    JwksCheckResponse,
    RollbackProbeResult,
)
from app.schemas.health import DatabaseHealthResponse, HealthResponse, OperationalFlags

router = APIRouter(prefix="/api/v1", tags=["foundation"])
router.include_router(identity_router)
router.include_router(vehicle_master_router)
router.include_router(autoparts_router)
router.include_router(autopassport_router)
router.include_router(autoreport_router)
router.include_router(autostudio_router)
router.include_router(autotrade_router)
router.include_router(commercial_router)
router.include_router(garage_service_router)
router.include_router(marketplace_router)
router.include_router(verifications_router)
router.include_router(org_hierarchy_router)
router.include_router(plan_matrix_router)
router.include_router(inventory_crm_router)
router.include_router(intelligence_radar_router)
router.include_router(qr_sellers_router)
SettingsDep = Annotated[Settings, Depends(get_settings)]
AuthSubjectDep = Annotated[AuthenticatedSubject, Depends(require_authenticated_subject)]


def _db_mode(settings: Settings) -> Literal["local-libsql", "remote-turso"]:
    return "local-libsql" if settings.database_mode == "local-libsql" else "remote-turso"


@router.get("/health", response_model=HealthResponse)
def read_health(settings: SettingsDep) -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        timestamp_utc=datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        database_mode=_db_mode(settings),
        flags=OperationalFlags(
            ai_paid_calls_enabled=settings.ai_paid_calls_enabled,
            notifications_test_mode=settings.notifications_test_mode,
            payments_test_mode=settings.payments_test_mode,
        ),
    )


@router.get("/health/db", response_model=DatabaseHealthResponse)
def read_database_health(settings: SettingsDep) -> DatabaseHealthResponse:
    try:
        with get_db_connection(settings) as conn:
            repo = FoundationProbeRepository(conn)
            fk_enabled, found_tables = repo.check_health()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "database_unavailable", "message": str(exc)},
        ) from exc

    ready = fk_enabled and len(found_tables) == 2
    return DatabaseHealthResponse(
        status="ok" if ready else "degraded",
        database_mode=_db_mode(settings),
        foreign_keys_enabled=fk_enabled,
        drizzle_tables_ready=ready,
        probe_tables_found=found_tables,
        timestamp_utc=datetime.now(UTC).isoformat().replace("+00:00", "Z"),
    )


@router.post(
    "/foundation/batches",
    response_model=FoundationBatchRead,
    status_code=status.HTTP_201_CREATED,
)
def create_foundation_batch(
    payload: FoundationBatchCreate,
    settings: SettingsDep,
) -> FoundationBatchRead:
    with get_db_connection(settings) as conn:
        repo = FoundationProbeRepository(conn)
        return repo.create_batch(payload)


@router.post(
    "/foundation/records",
    response_model=FoundationRecordRead,
    status_code=status.HTTP_201_CREATED,
)
def create_foundation_record(
    payload: FoundationRecordCreate,
    settings: SettingsDep,
) -> FoundationRecordRead:
    with get_db_connection(settings) as conn:
        repo = FoundationProbeRepository(conn)
        try:
            return repo.create_record(payload)
        except ForeignKeyViolationError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail={"code": "foreign_key_violation", "message": str(exc)},
            ) from exc


@router.get("/foundation/batches/{batch_id}", response_model=FoundationBatchWithRecords)
def read_foundation_batch(
    batch_id: str,
    settings: SettingsDep,
) -> FoundationBatchWithRecords:
    with get_db_connection(settings) as conn:
        repo = FoundationProbeRepository(conn)
        result = repo.get_batch_with_records(batch_id)
        if result is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "batch_not_found", "message": "Foundation probe batch not found"},
            )
        return result


@router.post("/foundation/rollback-probe", response_model=RollbackProbeResult)
def run_rollback_probe(settings: SettingsDep) -> RollbackProbeResult:
    with get_db_connection(settings) as conn:
        repo = FoundationProbeRepository(conn)
        return repo.execute_rollback_probe()


@router.get("/auth/jwks-check", response_model=JwksCheckResponse)
def verify_jwks_token(subject: AuthSubjectDep) -> JwksCheckResponse:
    return JwksCheckResponse(
        authenticated=True,
        subject=subject.subject,
        issuer=subject.issuer,
        audience=subject.audience,
    )
