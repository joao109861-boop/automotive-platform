"""Rotas REST /api/v1 para Comercialização (Etapa 07)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.security import (
    ActiveUserContext,
    AuthenticatedSubject,
    get_optional_authenticated_subject,
    require_active_user,
)
from app.modules.commercial.repository import CommercialRepository, WebhookSignatureError
from app.modules.commercial.schemas import (
    CommercialCatalogRead,
    CommercialSummaryRead,
    ConversationCreateRequest,
    ConversationRead,
    ConversationReportRequest,
    DealerB2bInventoryItemRead,
    DealerB2bVisibilityRequest,
    DealerBranchPublicRead,
    DealerContactsRead,
    DealerStorefrontRead,
    ExchangePreferenceRead,
    ExchangePreferenceUpsertRequest,
    ExchangeProposalCreateRequest,
    ExchangeProposalRead,
    ExchangeProposalStatusUpdateRequest,
    MessageCreateRequest,
    MessageRead,
    NotificationRead,
    OfferBuyerRead,
    OfferCreateRequest,
    OfferSellerListResponse,
    OfferSellerRead,
    OfferStatusUpdateRequest,
    PrivateOfferThresholdRead,
    PrivateOfferThresholdUpdateRequest,
    ProSellerContactsRead,
    ProSellerPublicRead,
    SandboxCheckoutRequest,
    SandboxCheckoutResponse,
    SandboxWebhookPayload,
    SandboxWebhookResponse,
    SubscriptionRead,
    WhatsAppClickResponse,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["commercial"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
ActiveUserDep = Annotated[ActiveUserContext, Depends(require_active_user)]
OptionalSubjectDep = Annotated[
    AuthenticatedSubject | None, Depends(get_optional_authenticated_subject)
]


def _map_error(exc: Exception) -> HTTPException:
    if isinstance(exc, WebhookSignatureError):
        return HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "invalid_webhook_signature", "message": str(exc)},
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


@router.get("/plans", response_model=CommercialCatalogRead)
def get_commercial_plans_catalog(settings: SettingsDep) -> CommercialCatalogRead:
    with get_db_connection(settings) as conn:
        return CommercialRepository(conn).list_catalog(
            payments_test_mode=settings.payments_test_mode
        )


@router.get("/commercial/summary", response_model=CommercialSummaryRead)
def get_commercial_summary(user: ActiveUserDep, settings: SettingsDep) -> CommercialSummaryRead:
    with get_db_connection(settings) as conn:
        return CommercialRepository(conn).get_summary(user.user_id)


@router.post(
    "/payments/sandbox/checkout",
    response_model=SandboxCheckoutResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_sandbox_checkout(
    payload: SandboxCheckoutRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SandboxCheckoutResponse:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).create_sandbox_checkout(
                user.user_id,
                payload,
                payments_test_mode=settings.payments_test_mode,
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/payments/webhooks/sandbox", response_model=SandboxWebhookResponse)
async def receive_sandbox_webhook(
    request: Request,
    payload: SandboxWebhookPayload,
    settings: SettingsDep,
    x_sandbox_signature: Annotated[str | None, Header(alias="X-Sandbox-Signature")] = None,
) -> SandboxWebhookResponse:
    raw_body = await request.body()
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).process_payment_webhook(
                raw_body=raw_body,
                signature_header=x_sandbox_signature,
                payload=payload,
            )
        except (
            WebhookSignatureError,
            PermissionDeniedError,
            ResourceNotFoundError,
            BusinessRuleError,
        ) as exc:
            raise _map_error(exc) from exc


@router.post("/subscriptions/{subscription_id}/simulate-expire", response_model=SubscriptionRead)
def simulate_subscription_expire(
    subscription_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SubscriptionRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).simulate_subscription_expiration(
                user.user_id, subscription_id, app_env=settings.app_env
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get("/listings/{listing_id}/offer-threshold", response_model=PrivateOfferThresholdRead)
def get_listing_offer_threshold(
    listing_id: str, user: ActiveUserDep, settings: SettingsDep
) -> PrivateOfferThresholdRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).get_offer_threshold(listing_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.put("/listings/{listing_id}/offer-threshold", response_model=PrivateOfferThresholdRead)
def upsert_listing_offer_threshold(
    listing_id: str,
    payload: PrivateOfferThresholdUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> PrivateOfferThresholdRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).upsert_offer_threshold(
                listing_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/offers", response_model=OfferBuyerRead, status_code=status.HTTP_201_CREATED)
def submit_simple_offer(
    payload: OfferCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OfferBuyerRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).create_offer(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/offers/sent", response_model=list[OfferBuyerRead])
def list_sent_offers(user: ActiveUserDep, settings: SettingsDep) -> list[OfferBuyerRead]:
    with get_db_connection(settings) as conn:
        return CommercialRepository(conn).list_sent_offers(user.user_id)


@router.get("/offers/received", response_model=OfferSellerListResponse)
def list_received_offers(
    user: ActiveUserDep, settings: SettingsDep
) -> OfferSellerListResponse:
    with get_db_connection(settings) as conn:
        return CommercialRepository(conn).list_received_offers(user.user_id)


@router.patch("/offers/{offer_id}", response_model=OfferSellerRead)
def update_offer_status(
    offer_id: str,
    payload: OfferStatusUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OfferSellerRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).update_offer_status(offer_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get("/listings/{listing_id}/exchange-preferences", response_model=ExchangePreferenceRead)
def get_listing_exchange_preferences(
    listing_id: str, settings: SettingsDep
) -> ExchangePreferenceRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).get_exchange_preferences(listing_id)
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.put("/listings/{listing_id}/exchange-preferences", response_model=ExchangePreferenceRead)
def upsert_listing_exchange_preferences(
    listing_id: str,
    payload: ExchangePreferenceUpsertRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ExchangePreferenceRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).upsert_exchange_preferences(
                listing_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/exchanges/proposals",
    response_model=ExchangeProposalRead,
    status_code=status.HTTP_201_CREATED,
)
def create_exchange_proposal(
    payload: ExchangeProposalCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ExchangeProposalRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).create_exchange_proposal(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/exchanges/proposals", response_model=list[ExchangeProposalRead])
def list_exchange_proposals(
    user: ActiveUserDep, settings: SettingsDep
) -> list[ExchangeProposalRead]:
    with get_db_connection(settings) as conn:
        return CommercialRepository(conn).list_exchange_proposals(user.user_id)


@router.patch("/exchanges/proposals/{proposal_id}", response_model=ExchangeProposalRead)
def update_exchange_proposal_status(
    proposal_id: str,
    payload: ExchangeProposalStatusUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ExchangeProposalRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).update_exchange_proposal_status(
                proposal_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.put("/exchanges/b2b/{listing_id}", response_model=DealerB2bInventoryItemRead)
def set_dealer_b2b_visibility(
    listing_id: str,
    payload: DealerB2bVisibilityRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DealerB2bInventoryItemRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).upsert_dealer_b2b_visibility(
                listing_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get("/exchanges/b2b", response_model=list[DealerB2bInventoryItemRead])
def list_dealer_b2b_network(
    user: ActiveUserDep, settings: SettingsDep
) -> list[DealerB2bInventoryItemRead]:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).list_dealer_b2b_network(user.user_id)
        except PermissionDeniedError as exc:
            raise _map_error(exc) from exc


@router.post("/conversations", response_model=ConversationRead, status_code=status.HTTP_201_CREATED)
def create_or_get_conversation(
    payload: ConversationCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ConversationRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).create_or_get_conversation(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/conversations", response_model=list[ConversationRead])
def list_conversations(user: ActiveUserDep, settings: SettingsDep) -> list[ConversationRead]:
    with get_db_connection(settings) as conn:
        return CommercialRepository(conn).list_conversations(user.user_id)


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageRead])
def list_conversation_messages(
    conversation_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
    after: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[MessageRead]:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).list_messages(
                conversation_id, user.user_id, after=after, limit=limit
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageRead,
    status_code=status.HTTP_201_CREATED,
)
def send_conversation_message(
    conversation_id: str,
    payload: MessageCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> MessageRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).send_message(conversation_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/conversations/{conversation_id}/report", response_model=ConversationRead)
def report_conversation_abuse(
    conversation_id: str,
    payload: ConversationReportRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ConversationRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).report_conversation_abuse(
                conversation_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post("/listings/{listing_id}/whatsapp-click", response_model=WhatsAppClickResponse)
def track_listing_whatsapp_click(
    listing_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> WhatsAppClickResponse:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).track_whatsapp_click(
                listing_id, user.user_id
            )
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.patch("/notifications/{notification_id}/read", response_model=NotificationRead)
def mark_notification_read(
    notification_id: str, user: ActiveUserDep, settings: SettingsDep
) -> NotificationRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).mark_notification_read(notification_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


def _parse_near_param(near: str | None) -> tuple[float | None, float | None]:
    if not near or "," not in near:
        return None, None
    parts = near.split(",", 1)
    try:
        lat = float(parts[0].strip())
        lng = float(parts[1].strip())
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "invalid_near", "message": "Use o formato near=lat,lng"},
        ) from None
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "invalid_near", "message": "Coordenadas fora do intervalo válido."},
        )
    return lat, lng


@router.get("/dealers/{organization_id}", response_model=DealerStorefrontRead)
def get_public_dealer_storefront(
    organization_id: str,
    settings: SettingsDep,
    q: str | None = Query(default=None, max_length=120),
    make: str | None = Query(default=None, max_length=80),
    min_year: int | None = Query(default=None, alias="minYear", ge=1900, le=2100),
    max_year: int | None = Query(default=None, alias="maxYear", ge=1900, le=2100),
    max_price_minor: int | None = Query(default=None, alias="maxPriceMinor", ge=0),
    near: str | None = Query(default=None, max_length=64),
) -> DealerStorefrontRead:
    near_lat, near_lng = _parse_near_param(near)
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).get_public_dealer_storefront(
                organization_id,
                q=q,
                make=make,
                min_year=min_year,
                max_year=max_year,
                max_price_minor=max_price_minor,
                near_lat=near_lat,
                near_lng=near_lng,
            )
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.get("/dealers/{organization_id}/branches", response_model=list[DealerBranchPublicRead])
def get_public_dealer_branches(
    organization_id: str,
    settings: SettingsDep,
    near: str | None = Query(default=None, max_length=64),
) -> list[DealerBranchPublicRead]:
    near_lat, near_lng = _parse_near_param(near)
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).get_public_dealer_branches(
                organization_id, near_lat=near_lat, near_lng=near_lng
            )
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.get("/dealers/{organization_id}/contacts", response_model=DealerContactsRead)
def get_dealer_contacts(
    organization_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
    branch_id: str | None = Query(default=None, alias="branchId"),
) -> DealerContactsRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).get_dealer_contacts_authenticated(
                organization_id, user.user_id, branch_id=branch_id
            )
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.get("/sellers/{user_id}", response_model=ProSellerPublicRead)
def get_public_pro_seller(user_id: str, settings: SettingsDep) -> ProSellerPublicRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).get_public_pro_seller_profile(user_id)
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.get("/sellers/{user_id}/contacts", response_model=ProSellerContactsRead)
def get_pro_seller_contacts(
    user_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ProSellerContactsRead:
    with get_db_connection(settings) as conn:
        try:
            return CommercialRepository(conn).get_pro_seller_contacts_authenticated(
                user_id, user.user_id
            )
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc
