"""Rotas REST /api/v1 para Marketplace / AutoMarket (Etapa 06)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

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
from app.modules.marketplace.repository import MarketplaceRepository
from app.modules.marketplace.schemas import (
    CompareRequest,
    CompareResponse,
    FavoriteCreateRequest,
    FavoriteRead,
    FinancingSimulationRequest,
    FinancingSimulationResponse,
    ListingDetailRead,
    ListingPackageRead,
    ListingPublishRequest,
    ListingStatusUpdateRequest,
    ListingSummaryRead,
    MyListingsResponse,
    SavedSearchCreateRequest,
    SavedSearchRead,
    SearchIntentRequest,
    SearchIntentResponse,
    TcoCalculationRead,
    TcoCalculationRequest,
)
from app.modules.marketplace.scoring import calculate_tco

router = APIRouter(tags=["marketplace"])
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


@router.get("/marketplace/packages", response_model=list[ListingPackageRead])
def list_marketplace_packages(settings: SettingsDep) -> list[ListingPackageRead]:
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).list_packages()


@router.post(
    "/listings/publish",
    response_model=ListingDetailRead,
    status_code=status.HTTP_201_CREATED,
)
def publish_marketplace_listing(
    payload: ListingPublishRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ListingDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return MarketplaceRepository(conn).publish_draft(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/marketplace/listings", response_model=list[ListingSummaryRead])
def search_marketplace_listings(
    settings: SettingsDep,
    subject: OptionalSubjectDep,
    q: str | None = None,
    country_code: Annotated[str | None, Query(alias="countryCode")] = None,
    currency_code: Annotated[str | None, Query(alias="currencyCode")] = None,
    max_amount_minor: Annotated[int | None, Query(alias="maxAmountMinor")] = None,
    body_style: Annotated[str | None, Query(alias="bodyStyle")] = None,
    fuel_type: Annotated[str | None, Query(alias="fuelType")] = None,
    transmission_type: Annotated[str | None, Query(alias="transmissionType")] = None,
    drivetrain: str | None = None,
    accepts_exchange: Annotated[bool | None, Query(alias="acceptsExchange")] = None,
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_km: Annotated[float | None, Query(alias="radiusKm", gt=0.0, le=2000.0)] = None,
) -> list[ListingSummaryRead]:
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).search_listings(
            q=q,
            country_code=country_code,
            currency_code=currency_code,
            max_amount_minor=max_amount_minor,
            body_style=body_style,
            fuel_type=fuel_type,
            transmission_type=transmission_type,
            drivetrain=drivetrain,
            accepts_exchange=accepts_exchange,
            lat=lat,
            lng=lng,
            radius_km=radius_km,
            actor_user_id=subject.subject if subject else None,
            record_event=True,
        )


@router.get("/marketplace/my-listings", response_model=MyListingsResponse)
def list_my_marketplace_listings(
    user: ActiveUserDep, settings: SettingsDep
) -> MyListingsResponse:
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).list_my_listings(user.user_id)


@router.patch(
    "/marketplace/listings/{listing_id}/status",
    response_model=ListingSummaryRead,
)
def update_my_listing_status(
    listing_id: str,
    payload: ListingStatusUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ListingSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return MarketplaceRepository(conn).update_listing_status(
                user.user_id, listing_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/marketplace/listings/{listing_id}", response_model=ListingDetailRead)
def get_marketplace_listing_detail(
    listing_id: str, settings: SettingsDep
) -> ListingDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return MarketplaceRepository(conn).get_listing_detail(listing_id)
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.get("/marketplace/media/{version_id}")
def get_public_marketplace_media(version_id: str, settings: SettingsDep) -> Response:
    with get_db_connection(settings) as conn:
        try:
            content, mime_type = MarketplaceRepository(conn).read_public_listing_media(version_id)
            return Response(
                content=content,
                media_type=mime_type,
                headers={"Cache-Control": "public, max-age=300"},
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post("/marketplace/search/intent", response_model=SearchIntentResponse)
def search_marketplace_by_intent(
    payload: SearchIntentRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SearchIntentResponse:
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).interpret_intent(
            payload,
            user_id=user.user_id,
            ai_paid_calls_enabled=settings.ai_paid_calls_enabled,
        )


@router.post("/ai/voice-intent", response_model=SearchIntentResponse)
def parse_voice_intent(
    payload: SearchIntentRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SearchIntentResponse:
    voice_payload = SearchIntentRequest(query=payload.query, inputMode="voice")
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).interpret_intent(
            voice_payload,
            user_id=user.user_id,
            ai_paid_calls_enabled=settings.ai_paid_calls_enabled,
        )


@router.post("/marketplace/compare", response_model=CompareResponse)
def compare_marketplace_items(
    payload: CompareRequest,
    settings: SettingsDep,
    subject: OptionalSubjectDep,
) -> CompareResponse:
    if subject is None and len(payload.items) > 2:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "guest_compare_limit",
                "message": (
                    "Visitantes podem comparar até 2 veículos. Faça login para comparar até 6."
                ),
            },
        )
    with get_db_connection(settings) as conn:
        try:
            return MarketplaceRepository(conn).compare_items(payload)
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.post("/marketplace/financing/simulate", response_model=FinancingSimulationResponse)
def simulate_marketplace_financing(
    payload: FinancingSimulationRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> FinancingSimulationResponse:
    with get_db_connection(settings) as conn:
        try:
            return MarketplaceRepository(conn).simulate_financing(user.user_id, payload)
        except BusinessRuleError as exc:
            raise _map_error(exc) from exc


@router.post("/marketplace/tco", response_model=TcoCalculationRead)
def compute_marketplace_tco(payload: TcoCalculationRequest) -> TcoCalculationRead:
    return calculate_tco(payload)


@router.get("/marketplace/favorites", response_model=list[FavoriteRead])
def list_marketplace_favorites(
    user: ActiveUserDep, settings: SettingsDep
) -> list[FavoriteRead]:
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).list_favorites(user.user_id)


@router.post(
    "/marketplace/favorites",
    response_model=FavoriteRead,
    status_code=status.HTTP_201_CREATED,
)
def add_marketplace_favorite(
    payload: FavoriteCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> FavoriteRead:
    with get_db_connection(settings) as conn:
        try:
            return MarketplaceRepository(conn).add_favorite(user.user_id, payload)
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.delete(
    "/marketplace/favorites/{listing_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_marketplace_favorite(
    listing_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> Response:
    with get_db_connection(settings) as conn:
        MarketplaceRepository(conn).remove_favorite(user.user_id, listing_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/marketplace/saved-searches", response_model=list[SavedSearchRead])
def list_marketplace_saved_searches(
    user: ActiveUserDep, settings: SettingsDep
) -> list[SavedSearchRead]:
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).list_saved_searches(user.user_id)


@router.post(
    "/marketplace/saved-searches",
    response_model=SavedSearchRead,
    status_code=status.HTTP_201_CREATED,
)
def create_marketplace_saved_search(
    payload: SavedSearchCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SavedSearchRead:
    with get_db_connection(settings) as conn:
        return MarketplaceRepository(conn).create_saved_search(user.user_id, payload)
