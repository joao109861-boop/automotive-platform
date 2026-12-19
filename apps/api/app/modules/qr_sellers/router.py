"""Rotas REST /api/v1 para QR Code, Compartilhamento, Equipe Comercial e Métricas."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status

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
from app.modules.marketplace.schemas import ListingSummaryRead
from app.modules.qr_sellers.repository import QrSellersRepository
from app.modules.qr_sellers.schemas import (
    AiCommercialOpportunityScanResponse,
    BatchSheetsRequest,
    BatchSheetsResponse,
    ListingCommercialUpdateRequest,
    ListingQrMetricsRead,
    ListingShareKitResponse,
    OrgCommercialSettingsRead,
    OrgCommercialSettingsUpdateRequest,
    OrgSellersOverviewResponse,
    PublicListingResolveResponse,
    QrEventTrackRequest,
    QrEventTrackResponse,
    QrLeadQualifyRequest,
    QrLeadQualifyResponse,
    SellerActivityResponse,
    SellerInviteResponse,
    SellerPerformanceMetricsRead,
    SellerTransferVehiclesRequest,
    SellerTransferVehiclesResponse,
    ShareLinkCreateRequest,
    ShareLinkRead,
    SheetDataRead,
    SheetGeneratedMarkRequest,
    StoreQrMetricsDashboardResponse,
    StoreSellerCreateRequest,
    StoreSellerRead,
    StoreSellerUpdateRequest,
    WhatsAppContactRequest,
    WhatsAppContactResponse,
    WhatsAppTemplateRead,
    WhatsAppTemplateUpsertRequest,
)

router = APIRouter(tags=["qr-sellers"])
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


# ------------------------------------------------------------------
# Equipe Comercial & Vendedores
# ------------------------------------------------------------------


@router.get(
    "/organizations/{org_id}/sellers",
    response_model=OrgSellersOverviewResponse,
)
def get_organization_sellers(
    org_id: str, user: ActiveUserDep, settings: SettingsDep
) -> OrgSellersOverviewResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).get_org_sellers_overview(org_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/sellers",
    response_model=StoreSellerRead,
    status_code=status.HTTP_201_CREATED,
)
def create_organization_seller(
    org_id: str,
    payload: StoreSellerCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> StoreSellerRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).create_seller(org_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch(
    "/organizations/{org_id}/sellers/{seller_id}",
    response_model=StoreSellerRead,
)
def update_organization_seller(
    org_id: str,
    seller_id: str,
    payload: StoreSellerUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> StoreSellerRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).update_seller(
                org_id, seller_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/sellers/{seller_id}/invite",
    response_model=SellerInviteResponse,
)
def invite_organization_seller(
    org_id: str, seller_id: str, user: ActiveUserDep, settings: SettingsDep
) -> SellerInviteResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).invite_seller(org_id, seller_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/sellers/{seller_id}/transfer-vehicles",
    response_model=SellerTransferVehiclesResponse,
)
def transfer_seller_vehicles(
    org_id: str,
    seller_id: str,
    payload: SellerTransferVehiclesRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SellerTransferVehiclesResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).transfer_seller_vehicles(
                org_id, seller_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get(
    "/organizations/{org_id}/sellers/{seller_id}/activity",
    response_model=SellerActivityResponse,
)
def get_organization_seller_activity(
    org_id: str, seller_id: str, user: ActiveUserDep, settings: SettingsDep
) -> SellerActivityResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).get_seller_activity(
                org_id, seller_id, user.user_id
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch(
    "/organizations/{org_id}/commercial-settings",
    response_model=OrgCommercialSettingsRead,
)
def update_organization_commercial_settings(
    org_id: str,
    payload: OrgCommercialSettingsUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> OrgCommercialSettingsRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).update_commercial_settings(
                org_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


# ------------------------------------------------------------------
# URL Pública Permanente, Compartilhamento, Fichas e Edição Comercial
# ------------------------------------------------------------------


@router.get(
    "/listings/public/{identifier}",
    response_model=PublicListingResolveResponse,
)
def resolve_public_listing_by_identifier(
    identifier: str,
    settings: SettingsDep,
    locale: Annotated[Literal["pt-BR", "es-PY"], Query()] = "pt-BR",
) -> PublicListingResolveResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).resolve_public_listing(identifier, locale=locale)
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.get(
    "/listings/{listing_id}/share-kit",
    response_model=ListingShareKitResponse,
)
def get_listing_share_kit(
    listing_id: str, user: ActiveUserDep, settings: SettingsDep
) -> ListingShareKitResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).get_share_kit(listing_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/listings/{listing_id}/share-links",
    response_model=ShareLinkRead,
    status_code=status.HTTP_201_CREATED,
)
def create_listing_share_link(
    listing_id: str,
    payload: ShareLinkCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ShareLinkRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).create_share_link(listing_id, user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch(
    "/listings/{listing_id}/commercial",
    response_model=ListingSummaryRead,
)
def update_listing_commercial_fields(
    listing_id: str,
    payload: ListingCommercialUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ListingSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).update_listing_commercial(
                listing_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/listings/{listing_id}/sheet-generated",
    response_model=SheetDataRead,
)
def mark_listing_sheet_generated(
    listing_id: str,
    payload: SheetGeneratedMarkRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> SheetDataRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).mark_sheet_generated(
                listing_id, user.user_id, payload.format_code
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/organizations/{org_id}/listings/sheets-batch",
    response_model=BatchSheetsResponse,
)
def generate_organization_sheets_batch(
    org_id: str,
    payload: BatchSheetsRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> BatchSheetsResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).generate_batch_sheets(
                org_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


# ------------------------------------------------------------------
# WhatsApp Dinâmico & Templates
# ------------------------------------------------------------------


@router.post(
    "/listings/{listing_id}/whatsapp-contact",
    response_model=WhatsAppContactResponse,
)
def resolve_listing_whatsapp_contact(
    listing_id: str,
    payload: WhatsAppContactRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> WhatsAppContactResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).resolve_whatsapp_contact(
                listing_id, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/admin/whatsapp-templates", response_model=list[WhatsAppTemplateRead])
def list_admin_whatsapp_templates(
    user: ActiveUserDep, settings: SettingsDep
) -> list[WhatsAppTemplateRead]:
    _ = user
    with get_db_connection(settings) as conn:
        return QrSellersRepository(conn).list_whatsapp_templates()


@router.put(
    "/admin/whatsapp-templates/{template_key}",
    response_model=WhatsAppTemplateRead,
)
def upsert_admin_whatsapp_template(
    template_key: str,
    payload: WhatsAppTemplateUpsertRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> WhatsAppTemplateRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).upsert_whatsapp_template(
                template_key, user.user_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


# ------------------------------------------------------------------
# Rastreamento, Qualificação de Leads, Métricas & IA Premium
# ------------------------------------------------------------------


@router.post(
    "/qr-events/track",
    response_model=QrEventTrackResponse,
    status_code=status.HTTP_201_CREATED,
)
def track_qr_listing_event(
    payload: QrEventTrackRequest,
    settings: SettingsDep,
    subject: OptionalSubjectDep,
    user_agent: Annotated[str | None, Header(alias="User-Agent")] = None,
) -> QrEventTrackResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).track_qr_event(
                payload,
                actor_user_id=subject.subject if subject else None,
                user_agent=user_agent,
            )
        except (ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/qr-leads/qualify",
    response_model=QrLeadQualifyResponse,
    status_code=status.HTTP_201_CREATED,
)
def qualify_qr_commercial_lead(
    payload: QrLeadQualifyRequest, user: ActiveUserDep, settings: SettingsDep
) -> QrLeadQualifyResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).qualify_lead(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/qr-metrics/listings/{listing_id}", response_model=ListingQrMetricsRead)
def get_qr_listing_metrics(
    listing_id: str, user: ActiveUserDep, settings: SettingsDep
) -> ListingQrMetricsRead:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).get_listing_metrics(listing_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get(
    "/qr-metrics/organizations/{org_id}/sellers",
    response_model=list[SellerPerformanceMetricsRead],
)
def get_qr_sellers_metrics(
    org_id: str, user: ActiveUserDep, settings: SettingsDep
) -> list[SellerPerformanceMetricsRead]:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).get_org_sellers_metrics(org_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.get(
    "/qr-metrics/organizations/{org_id}/store",
    response_model=StoreQrMetricsDashboardResponse,
)
def get_qr_store_metrics_dashboard(
    org_id: str, user: ActiveUserDep, settings: SettingsDep
) -> StoreQrMetricsDashboardResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).get_store_qr_dashboard(org_id, user.user_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/qr-metrics/organizations/{org_id}/ai-opportunities/scan",
    response_model=AiCommercialOpportunityScanResponse,
)
def run_qr_ai_commercial_opportunities_scan(
    org_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
    local_date_key: Annotated[str | None, Query(alias="localDateKey")] = None,
) -> AiCommercialOpportunityScanResponse:
    with get_db_connection(settings) as conn:
        try:
            return QrSellersRepository(conn).run_ai_commercial_opportunities_scan(
                org_id, user.user_id, local_date_key=local_date_key
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc
