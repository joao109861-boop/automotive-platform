"""Rotas REST /api/v1 para Inteligência IPD, B2B, Radar Diário IA, Reputação e Agentes."""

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
from app.modules.intelligence_radar.repository import DomainApiError, IntelligenceRadarRepository
from app.modules.intelligence_radar.schemas import (
    AcquisitionEvaluateRequest,
    AcquisitionEvaluateResponse,
    AiAgentCatalogResponse,
    AiAgentRunRequest,
    AiAgentRunResponse,
    B2bOfferCreateRequest,
    B2bOfferRead,
    CurrencyCode,
    MarketIntelligenceResponse,
    OpportunityPreferencesRead,
    OpportunityPreferencesUpsertRequest,
    OpportunityResultRead,
    RadarOverviewResponse,
    RadarResultStatusUpdateRequest,
    RadarRunRequest,
    RadarRunResponse,
    ReputationSummaryResponse,
    SellerReviewCreateRequest,
    SellerReviewModerateRequest,
    SellerReviewRead,
    SubjectType,
)

router = APIRouter(tags=["intelligence-radar"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
ActiveUserDep = Annotated[ActiveUserContext, Depends(require_active_user)]
OptionalSubjectDep = Annotated[
    AuthenticatedSubject | None, Depends(get_optional_authenticated_subject)
]


def _map_error(exc: Exception) -> HTTPException:
    if isinstance(exc, DomainApiError):
        return HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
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
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "business_rule_violation", "message": str(exc)},
        )
    return HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={"code": "bad_request", "message": str(exc)},
    )


@router.get("/intelligence/market", response_model=MarketIntelligenceResponse)
def get_market_intelligence(
    settings: SettingsDep,
    subject: OptionalSubjectDep,
    country_code: Annotated[str | None, Query(alias="countryCode")] = None,
    make: Annotated[str | None, Query()] = None,
    model: Annotated[str | None, Query()] = None,
    currency_code: Annotated[CurrencyCode, Query(alias="currencyCode")] = "BRL",
) -> MarketIntelligenceResponse:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.get_market_intelligence(
                user_id=subject.subject if subject else None,
                country_code=country_code,
                make=make,
                model=model,
                currency_code=currency_code,
            )
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post("/intelligence/acquisition-evaluate", response_model=AcquisitionEvaluateResponse)
def evaluate_acquisition(
    payload: AcquisitionEvaluateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AcquisitionEvaluateResponse:
    _ = user
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.evaluate_acquisition(payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.get("/b2b/offers", response_model=list[B2bOfferRead])
def list_b2b_offers(
    user: ActiveUserDep,
    settings: SettingsDep,
) -> list[B2bOfferRead]:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.list_b2b_offers(user_id=user.user_id)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post("/b2b/offers", response_model=B2bOfferRead, status_code=status.HTTP_201_CREATED)
def create_b2b_offer(
    payload: B2bOfferCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> B2bOfferRead:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.create_b2b_offer(user_id=user.user_id, payload=payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.get("/radar/overview", response_model=RadarOverviewResponse)
def get_radar_overview(
    user: ActiveUserDep,
    settings: SettingsDep,
) -> RadarOverviewResponse:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.get_radar_overview(user_id=user.user_id)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.put("/radar/preferences", response_model=OpportunityPreferencesRead)
def upsert_radar_preferences(
    payload: OpportunityPreferencesUpsertRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OpportunityPreferencesRead:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.upsert_radar_preferences(user_id=user.user_id, payload=payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post("/radar/run", response_model=RadarRunResponse)
def run_radar_now(
    payload: RadarRunRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> RadarRunResponse:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.run_radar_for_user(
                user_id=user.user_id,
                local_date_key=payload.local_date_key,
            )
        except Exception as exc:
            raise _map_error(exc) from exc


@router.patch("/radar/results/{result_id}", response_model=OpportunityResultRead)
def update_radar_result(
    result_id: str,
    payload: RadarResultStatusUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OpportunityResultRead:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.update_radar_result_status(
                user_id=user.user_id,
                result_id=result_id,
                status_value=payload.status,
            )
        except Exception as exc:
            raise _map_error(exc) from exc


@router.get("/reputation/{subject_type}/{subject_id}", response_model=ReputationSummaryResponse)
def get_reputation_summary(
    subject_type: SubjectType,
    subject_id: str,
    settings: SettingsDep,
) -> ReputationSummaryResponse:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.get_reputation_summary(subject_type=subject_type, subject_id=subject_id)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post(
    "/reputation/reviews",
    response_model=SellerReviewRead,
    status_code=status.HTTP_201_CREATED,
)
def create_seller_review(
    payload: SellerReviewCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SellerReviewRead:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.create_review(reviewer_user_id=user.user_id, payload=payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post(
    "/admin/reputation/reviews/{review_id}/moderate",
    response_model=SellerReviewRead,
)
def moderate_seller_review(
    review_id: str,
    payload: SellerReviewModerateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SellerReviewRead:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.moderate_review(
                admin_user_id=user.user_id,
                review_id=review_id,
                payload=payload,
            )
        except Exception as exc:
            raise _map_error(exc) from exc


@router.get("/ai-agents/catalog", response_model=AiAgentCatalogResponse)
def get_ai_agents_catalog(
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AiAgentCatalogResponse:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.get_ai_agents_catalog(user_id=user.user_id)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post("/ai-agents/run", response_model=AiAgentRunResponse)
def run_ai_agent(
    payload: AiAgentRunRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> AiAgentRunResponse:
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        try:
            return repo.run_ai_agent(user_id=user.user_id, payload=payload)
        except Exception as exc:
            raise _map_error(exc) from exc
