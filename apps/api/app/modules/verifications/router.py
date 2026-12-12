"""Rotas REST /api/v1 para verificações, veículos de troca e eventos analíticos (Marco 1)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status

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
from app.modules.verifications.repository import VerificationsRepository
from app.modules.verifications.schemas import (
    AdminVerificationReviewRequest,
    ContactProfileRead,
    ContactProfileUpsertRequest,
    ListingAnalyticsSummaryRead,
    ListingEventCreateRequest,
    ListingEventRead,
    OtpConfirmPayload,
    OtpRequestPayload,
    PendingIdentityVerificationItem,
    PersonalIdentitySubmitRequest,
    TradeInCreateRequest,
    TradeInRead,
    VerificationRecordRead,
    VerificationsSummaryResponse,
)

router = APIRouter(tags=["verifications"])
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


@router.get("/verifications/me", response_model=VerificationsSummaryResponse)
def get_my_verifications(
    user: ActiveUserDep, settings: SettingsDep
) -> VerificationsSummaryResponse:
    with get_db_connection(settings) as conn:
        return VerificationsRepository(conn).get_summary(
            user.user_id, notifications_test_mode=settings.notifications_test_mode
        )


@router.put("/verifications/contact", response_model=ContactProfileRead)
def update_my_contact_profile(
    payload: ContactProfileUpsertRequest, user: ActiveUserDep, settings: SettingsDep
) -> ContactProfileRead:
    with get_db_connection(settings) as conn:
        return VerificationsRepository(conn).upsert_contact_profile(user.user_id, payload)


@router.post(
    "/verifications/otp/request",
    response_model=VerificationRecordRead,
    status_code=status.HTTP_201_CREATED,
)
def request_contact_otp(
    payload: OtpRequestPayload, user: ActiveUserDep, settings: SettingsDep
) -> VerificationRecordRead:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).request_otp(
                user.user_id,
                user.email,
                payload,
                notifications_test_mode=settings.notifications_test_mode,
            )
        except BusinessRuleError as exc:
            raise _map_error(exc) from exc


@router.post("/verifications/otp/confirm", response_model=VerificationRecordRead)
def confirm_contact_otp(
    payload: OtpConfirmPayload, user: ActiveUserDep, settings: SettingsDep
) -> VerificationRecordRead:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).confirm_otp(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/verifications/identity/submit",
    response_model=VerificationRecordRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_personal_identity(
    payload: PersonalIdentitySubmitRequest, user: ActiveUserDep, settings: SettingsDep
) -> VerificationRecordRead:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).submit_personal_identity(user.user_id, payload)
        except BusinessRuleError as exc:
            raise _map_error(exc) from exc


@router.get(
    "/admin/verifications/pending",
    response_model=list[PendingIdentityVerificationItem],
)
def list_pending_identity_verifications(
    user: ActiveUserDep, settings: SettingsDep
) -> list[PendingIdentityVerificationItem]:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).list_pending_identity_verifications(user.user_id)
        except PermissionDeniedError as exc:
            raise _map_error(exc) from exc


@router.post(
    "/admin/verifications/{verification_id}/review",
    response_model=VerificationRecordRead,
)
def review_personal_identity(
    verification_id: str,
    payload: AdminVerificationReviewRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> VerificationRecordRead:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).admin_review_identity(
                user.user_id, verification_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/trade-ins", response_model=list[TradeInRead])
def list_my_trade_ins(user: ActiveUserDep, settings: SettingsDep) -> list[TradeInRead]:
    with get_db_connection(settings) as conn:
        return VerificationsRepository(conn).list_trade_ins(user.user_id)


@router.post("/trade-ins", response_model=TradeInRead, status_code=status.HTTP_201_CREATED)
def create_trade_in(
    payload: TradeInCreateRequest, user: ActiveUserDep, settings: SettingsDep
) -> TradeInRead:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).create_trade_in(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.delete("/trade-ins/{trade_in_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trade_in(
    trade_in_id: str, user: ActiveUserDep, settings: SettingsDep
) -> Response:
    with get_db_connection(settings) as conn:
        try:
            VerificationsRepository(conn).delete_trade_in(user.user_id, trade_in_id)
            return Response(status_code=status.HTTP_204_NO_CONTENT)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/analytics/listing-events",
    response_model=ListingEventRead,
    status_code=status.HTTP_201_CREATED,
)
def record_listing_event(
    payload: ListingEventCreateRequest,
    settings: SettingsDep,
    subject: OptionalSubjectDep,
) -> ListingEventRead:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).record_listing_event(
                payload,
                actor_user_id=subject.subject if subject else None,
            )
        except ResourceNotFoundError as exc:
            raise _map_error(exc) from exc


@router.get(
    "/analytics/listings/{listing_id}/summary",
    response_model=ListingAnalyticsSummaryRead,
)
def read_listing_analytics_summary(
    listing_id: str, user: ActiveUserDep, settings: SettingsDep
) -> ListingAnalyticsSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return VerificationsRepository(conn).get_listing_analytics_summary(
                listing_id, user.user_id
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc
