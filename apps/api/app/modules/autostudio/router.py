"""Rotas REST /api/v1 para AutoStudio (Etapa 05)."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection
from app.core.logging import correlation_id_ctx
from app.core.security import ActiveUserContext, require_active_user
from app.modules.autostudio.repository import AutoStudioRepository, DraftRevisionConflictError
from app.modules.autostudio.schemas import (
    ApprovalRecordRead,
    AssetDamageUpdateRequest,
    AssetPlateUpdateRequest,
    CreditAccountRead,
    DraftCreateRequest,
    DraftDeleteRead,
    DraftDetailRead,
    DraftDocumentDeleteRead,
    DraftDocumentRead,
    DraftIdentityResolutionRead,
    DraftIdentityResolutionRequest,
    DraftSummaryRead,
    DraftUpdateRequest,
    ExpiredDraftCleanupRead,
    JobQuoteRead,
    JobQuoteRequest,
    MediaApprovalRequest,
    MediaAssetDeleteRead,
    MediaAssetRead,
    ModerationCaseRead,
    ModerationReviewRequest,
    PhotoCaptureStepRead,
    PresaleRecommendationRead,
    PresaleRecommendationUpdateRequest,
    PresaleReportRead,
    ProcessingJobCreateRequest,
    ProcessingJobRead,
    ShowroomBrandingRead,
    ShowroomBrandingUpsertRequest,
    ShowroomTemplateRead,
    UploadSessionCreateRequest,
    UploadSessionRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)

router = APIRouter(tags=["autostudio"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
ActiveUserDep = Annotated[ActiveUserContext, Depends(require_active_user)]


def _map_error(exc: Exception) -> HTTPException:
    if isinstance(exc, DraftRevisionConflictError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "draft_revision_conflict",
                "message": str(exc),
                "currentRevision": exc.current_revision,
            },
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
    err_text = str(exc).lower()
    if "no such column" in err_text or "no such table" in err_text:
        return HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "database_schema_outdated",
                "message": (
                    "O schema do banco de dados está desatualizado em relação à aplicação. "
                    "Aplique as migrations pendentes."
                ),
                "correlationId": correlation_id_ctx.get("-"),
            },
        )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail={
            "code": "internal_error",
            "message": "Unexpected error",
            "correlationId": correlation_id_ctx.get("-"),
        },
    )


@router.get("/showrooms/templates", response_model=list[ShowroomTemplateRead])
def list_showroom_templates(
    settings: SettingsDep,
    body_style: Annotated[str | None, Query(alias="bodyStyle")] = None,
) -> list[ShowroomTemplateRead]:
    with get_db_connection(settings) as conn:
        return AutoStudioRepository(conn).list_showroom_templates(body_style=body_style)


@router.put("/showrooms/branding/{org_id}", response_model=ShowroomBrandingRead)
def upsert_showroom_branding(
    org_id: str,
    payload: ShowroomBrandingUpsertRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ShowroomBrandingRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).upsert_showroom_branding(
                user.user_id, org_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/media/capture-steps", response_model=list[PhotoCaptureStepRead])
def list_media_capture_steps(settings: SettingsDep) -> list[PhotoCaptureStepRead]:
    with get_db_connection(settings) as conn:
        return AutoStudioRepository(conn).list_capture_steps()


@router.get("/credits/account", response_model=CreditAccountRead)
def read_credit_account(
    user: ActiveUserDep,
    settings: SettingsDep,
    organization_id: Annotated[str | None, Query(alias="organizationId")] = None,
) -> CreditAccountRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).get_or_create_credit_account(
                user.user_id, organization_id
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/autostudio/drafts",
    response_model=DraftSummaryRead,
    status_code=status.HTTP_201_CREATED,
)
def create_autostudio_draft(
    payload: DraftCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DraftSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).create_draft(user.user_id, payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.get("/autostudio/drafts", response_model=list[DraftSummaryRead])
def list_autostudio_drafts(
    user: ActiveUserDep,
    settings: SettingsDep,
) -> list[DraftSummaryRead]:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).list_drafts(user.user_id)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post("/autostudio/drafts/cleanup-expired", response_model=ExpiredDraftCleanupRead)
def cleanup_expired_autostudio_drafts(
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ExpiredDraftCleanupRead:
    with get_db_connection(settings) as conn:
        purged_drafts, purged_vehicles = AutoStudioRepository(conn).purge_expired_drafts(
            owner_user_id=user.user_id
        )
        return ExpiredDraftCleanupRead(
            purgedDrafts=purged_drafts,
            purgedVehicles=purged_vehicles,
        )


@router.get("/autostudio/drafts/{draft_id}", response_model=DraftDetailRead)
def get_autostudio_draft(
    draft_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DraftDetailRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).get_draft_detail(user.user_id, draft_id)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.patch("/autostudio/drafts/{draft_id}", response_model=DraftSummaryRead)
def update_autostudio_draft(
    draft_id: str,
    payload: DraftUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DraftSummaryRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).update_draft(user.user_id, draft_id, payload)
        except Exception as exc:
            raise _map_error(exc) from exc


@router.post(
    "/autostudio/drafts/{draft_id}/resolve-identity",
    response_model=DraftIdentityResolutionRead,
)
def resolve_autostudio_draft_identity(
    draft_id: str,
    payload: DraftIdentityResolutionRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DraftIdentityResolutionRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).resolve_draft_identity(
                user.user_id, draft_id, payload
            )
        except Exception as exc:
            raise _map_error(exc) from exc


@router.delete("/autostudio/drafts/{draft_id}", response_model=DraftDeleteRead)
def delete_autostudio_draft(
    draft_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DraftDeleteRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).delete_draft(user.user_id, draft_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/media/upload-sessions",
    response_model=UploadSessionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_media_upload_session(
    payload: UploadSessionCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> UploadSessionRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).create_upload_session(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/media/uploads/{asset_id}", response_model=MediaAssetRead)
async def upload_media_binary(
    asset_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
    upload_token: Annotated[str, Form(alias="uploadToken")],
    file: Annotated[UploadFile, File()],
    plate_detected: Annotated[bool, Form(alias="plateDetected")] = False,
    plate_bbox_json: Annotated[str | None, Form(alias="plateBboxJson")] = None,
    vehicles_offered_for_sale: Annotated[
        int, Form(alias="vehiclesOfferedForSale", ge=1, le=20)
    ] = 1,
    auto_approve: Annotated[bool, Form(alias="autoApprove")] = False,
) -> MediaAssetRead:
    raw_bytes = await file.read()
    plate_bbox: tuple[float, float, float, float] | None = None
    if plate_bbox_json:
        try:
            parsed = json.loads(plate_bbox_json)
            if isinstance(parsed, list) and len(parsed) == 4:
                plate_bbox = (
                    float(parsed[0]),
                    float(parsed[1]),
                    float(parsed[2]),
                    float(parsed[3]),
                )
        except (ValueError, TypeError) as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail={"code": "invalid_plate_bbox", "message": "Invalid plateBboxJson"},
            ) from exc

    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).complete_media_upload(
                user_id=user.user_id,
                asset_id=asset_id,
                upload_token=upload_token,
                raw_bytes=raw_bytes,
                plate_detected=plate_detected,
                plate_bbox=plate_bbox,
                vehicles_offered_for_sale=vehicles_offered_for_sale,
                auto_approve=auto_approve,
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch("/autostudio/media/assets/{asset_id}/plate", response_model=MediaAssetRead)
def update_media_asset_plate(
    asset_id: str,
    payload: AssetPlateUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> MediaAssetRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).update_asset_plate_mask(
                user.user_id, asset_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.patch("/autostudio/media/assets/{asset_id}/damage", response_model=MediaAssetRead)
def update_media_asset_damage(
    asset_id: str,
    payload: AssetDamageUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> MediaAssetRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).update_asset_damage_details(
                user.user_id, asset_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.delete("/autostudio/media/assets/{asset_id}", response_model=MediaAssetDeleteRead)
def delete_autostudio_media_asset(
    asset_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> MediaAssetDeleteRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).delete_media_asset(user.user_id, asset_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/media/versions/{version_id}/content")
def get_media_version_content(
    version_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> Response:
    with get_db_connection(settings) as conn:
        try:
            content, mime_type = AutoStudioRepository(conn).read_version_content(
                user.user_id, version_id
            )
            return Response(
                content=content,
                media_type=mime_type,
                headers={"Cache-Control": "private, max-age=60"},
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post("/jobs/quote", response_model=JobQuoteRead)
def quote_autostudio_job(
    payload: JobQuoteRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> JobQuoteRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).quote_job(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/jobs",
    response_model=ProcessingJobRead,
    status_code=status.HTTP_201_CREATED,
)
def create_autostudio_job(
    payload: ProcessingJobCreateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ProcessingJobRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).create_job(
                user.user_id, payload, app_env=settings.app_env
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/jobs/{job_id}/run", response_model=ProcessingJobRead)
def run_autostudio_job(
    job_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ProcessingJobRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).run_job(user.user_id, job_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post("/media/approvals", response_model=list[ApprovalRecordRead])
def approve_autostudio_media(
    payload: MediaApprovalRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> list[ApprovalRecordRead]:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).approve_media_versions(user.user_id, payload)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/moderation/cases", response_model=list[ModerationCaseRead])
def list_moderation_cases(
    user: ActiveUserDep,
    settings: SettingsDep,
    draft_id: Annotated[str | None, Query(alias="draftId")] = None,
) -> list[ModerationCaseRead]:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).list_moderation_cases(
                user.user_id, draft_id=draft_id
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post("/moderation/cases/{case_id}/review", response_model=ModerationCaseRead)
def review_moderation_case(
    case_id: str,
    payload: ModerationReviewRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> ModerationCaseRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).review_moderation_case(
                user.user_id, case_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/presale/drafts/{draft_id}/report",
    response_model=PresaleReportRead,
    status_code=status.HTTP_201_CREATED,
)
def generate_presale_report(
    draft_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> PresaleReportRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).generate_presale_report(user.user_id, draft_id)
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.patch("/presale/recommendations/{rec_id}", response_model=PresaleRecommendationRead)
def update_presale_recommendation(
    rec_id: str,
    payload: PresaleRecommendationUpdateRequest,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> PresaleRecommendationRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).update_presale_recommendation(
                user.user_id, rec_id, payload
            )
        except (PermissionDeniedError, ResourceNotFoundError) as exc:
            raise _map_error(exc) from exc


@router.post(
    "/autostudio/drafts/{draft_id}/documents",
    response_model=DraftDocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_draft_document(
    draft_id: str,
    file: Annotated[UploadFile, File()],
    user: ActiveUserDep,
    settings: SettingsDep,
    document_category: Annotated[str, Form(alias="documentCategory")] = "maintenance_receipt",
    notes: Annotated[str | None, Form()] = None,
) -> DraftDocumentRead:
    raw_bytes = await file.read()
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).upload_draft_document(
                user_id=user.user_id,
                draft_id=draft_id,
                filename=file.filename or "documento",
                mime_type=file.content_type or "",
                raw_bytes=raw_bytes,
                document_category=document_category,
                notes=notes,
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc


@router.get("/autostudio/documents/{document_id}/content")
def get_draft_document_content(
    document_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> Response:
    with get_db_connection(settings) as conn:
        try:
            data, mime_type, filename = AutoStudioRepository(conn).read_draft_document_content(
                user.user_id, document_id
            )
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc
    safe_name = filename.replace('"', "").replace("\r", "").replace("\n", "")
    return Response(
        content=data,
        media_type=mime_type,
        headers={
            "Content-Disposition": f'inline; filename="{safe_name}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete(
    "/autostudio/documents/{document_id}",
    response_model=DraftDocumentDeleteRead,
)
def delete_draft_document(
    document_id: str,
    user: ActiveUserDep,
    settings: SettingsDep,
) -> DraftDocumentDeleteRead:
    with get_db_connection(settings) as conn:
        try:
            return AutoStudioRepository(conn).delete_draft_document(user.user_id, document_id)
        except (PermissionDeniedError, ResourceNotFoundError, BusinessRuleError) as exc:
            raise _map_error(exc) from exc
