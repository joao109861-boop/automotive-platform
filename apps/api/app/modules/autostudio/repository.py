"""Repositório SQL parametrizado do módulo AutoStudio (Etapa 05)."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.autostudio.constants import (
    ALLOWED_DAMAGE_TYPES,
    ALLOWED_DRAFT_STATUSES,
    BLOCKED_STAGE05_STATUSES,
    INITIAL_SANDBOX_CREDITS,
    JOB_CREDIT_COSTS,
    MAX_DAMAGE_MARKERS_PER_ASSET,
    MAX_DAMAGE_NOTES_LEN,
    MAX_DAMAGE_PHOTOS_PER_DRAFT,
    PHOTO_CAPTURE_STEPS,
    SHOWROOM_TEMPLATES,
)
from app.modules.autostudio.pipeline import (
    BrandingSpec,
    MediaValidationError,
    ShowroomSpec,
    compose_virtual_showroom,
    create_public_anonymized_original,
    validate_and_strip_exif,
)
from app.modules.autostudio.schemas import (
    ApprovalRecordRead,
    AssetDamageUpdateRequest,
    AssetPlateUpdateRequest,
    CreditAccountRead,
    CreditLedgerEntryRead,
    DamageMarkerPoint,
    DraftCreateRequest,
    DraftDeleteRead,
    DraftDetailRead,
    DraftDocumentDeleteRead,
    DraftDocumentRead,
    DraftIdentityResolutionRead,
    DraftIdentityResolutionRequest,
    DraftStatusHistoryRead,
    DraftSummaryRead,
    DraftUpdateRequest,
    DraftVehicleSummaryRead,
    JobQuoteRead,
    JobQuoteRequest,
    MediaApprovalRequest,
    MediaAssetDeleteRead,
    MediaAssetRead,
    MediaVersionRead,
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
from app.modules.autostudio.storage import MediaStorage
from app.modules.identity.repository import (
    BusinessRuleError,
    IdentityRepository,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.vehicle_master.identity_resolver import (
    ProvisionalVehicleInput,
    VehicleIdentityResolver,
)
from app.modules.vehicle_master.normalization import normalize_odometer_km


class DraftRevisionConflictError(Exception):
    """Lançada quando uma aba tenta salvar um rascunho com revisão desatualizada (HTTP 409)."""

    def __init__(self, current_revision: int, message: str | None = None) -> None:
        self.current_revision = current_revision
        super().__init__(
            message
            or "Este rascunho foi atualizado em outra aba ou sessão. Recarregue antes de salvar."
        )

DRAFT_RETENTION_HOURS = 48

_VEHICLE_REF_CHECKS: tuple[tuple[str, str], ...] = (
    ("listing_drafts", "vehicle_id"),
    ("media_assets", "vehicle_id"),
    ("listings", "vehicle_id"),
    ("parts_requests", "vehicle_id"),
    ("vehicle_trade_ins", "vehicle_id"),
    ("exchange_proposals", "offered_vehicle_id"),
    ("ownership_links", "vehicle_id"),
    ("odometer_records", "vehicle_id"),
    ("vehicle_history_events", "vehicle_id"),
    ("service_requests", "vehicle_id"),
    ("maintenance_records", "vehicle_id"),
    ("appointments", "vehicle_id"),
    ("inventory_periods", "vehicle_id"),
    ("inventory_movements", "vehicle_id"),
    ("crm_leads", "vehicle_id"),
    ("sales_records", "vehicle_id"),
    ("b2b_offers", "vehicle_id"),
    ("opportunity_results", "vehicle_id"),
)


def _compute_draft_expires_at(created_at_iso: str) -> str:
    try:
        parsed = datetime.fromisoformat(created_at_iso.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=UTC)
        return (parsed + timedelta(hours=DRAFT_RETENTION_HOURS)).isoformat().replace("+00:00", "Z")
    except ValueError:
        return (
            (datetime.now(UTC) + timedelta(hours=DRAFT_RETENTION_HOURS))
            .isoformat()
            .replace("+00:00", "Z")
        )


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _upload_hmac_key() -> bytes:
    seed = (
        os.environ.get("BETTER_AUTH_SECRET", "").strip()
        or os.environ.get("TURSO_AUTH_TOKEN", "").strip()
        or "autostudio-ephemeral-local-upload-hmac-key"
    )
    return hashlib.sha256(f"upload:{seed}".encode()).digest()


def _sign_upload_token(asset_id: str, user_id: str, expires_epoch: int) -> str:
    msg = f"{asset_id}:{user_id}:{expires_epoch}".encode()
    sig = hmac.new(_upload_hmac_key(), msg, hashlib.sha256).hexdigest()
    return f"{expires_epoch}.{sig}"


def _verify_upload_token(asset_id: str, user_id: str, token: str) -> bool:
    parts = token.strip().split(".")
    if len(parts) != 2:
        return False
    try:
        expires_epoch = int(parts[0])
    except ValueError:
        return False
    if expires_epoch < int(time.time()):
        return False
    expected = _sign_upload_token(asset_id, user_id, expires_epoch)
    return hmac.compare_digest(expected, token.strip())


class AutoStudioRepository:
    """Orquestra persistência, créditos sandbox, moderação e pré-venda do AutoStudio."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn
        self.storage = MediaStorage(conn)

    def ensure_catalog_seeded(self) -> None:
        """Popula cenários showroom e passos de captura guiada de forma idempotente."""
        existing_tpl = self.conn.execute("SELECT COUNT(*) FROM showroom_templates").fetchone()
        existing_steps = self.conn.execute("SELECT COUNT(*) FROM photo_capture_steps").fetchone()
        if (
            existing_tpl
            and int(existing_tpl[0]) >= len(SHOWROOM_TEMPLATES)
            and existing_steps
            and int(existing_steps[0]) >= len(PHOTO_CAPTURE_STEPS)
        ):
            return

        now = _utc_now()

        def _seed() -> None:
            for tpl in SHOWROOM_TEMPLATES:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO showroom_templates (
                        id, slug, name_pt, name_es, category_tags_json, supported_angles_json,
                        palette_top_hex, palette_bottom_hex, floor_hex, accent_hex,
                        license_status, is_active, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'licensed_internal', 1, ?)
                    """,
                    (
                        tpl["id"],
                        tpl["slug"],
                        tpl["name_pt"],
                        tpl["name_es"],
                        json.dumps(tpl["category_tags"]),
                        json.dumps(tpl["supported_angles"]),
                        tpl["palette_top_hex"],
                        tpl["palette_bottom_hex"],
                        tpl["floor_hex"],
                        tpl["accent_hex"],
                        now,
                    ),
                )
            for step in PHOTO_CAPTURE_STEPS:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO photo_capture_steps (
                        code, sort_order, is_required, angle_group,
                        title_pt, title_es, guide_pt, guide_es, silhouette_key
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        step["code"],
                        int(step["sort_order"]),
                        1 if step["is_required"] else 0,
                        step["angle_group"],
                        step["title_pt"],
                        step["title_es"],
                        step["guide_pt"],
                        step["guide_es"],
                        step["silhouette_key"],
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def _is_admin(self, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND profile_type = 'admin' AND status = 'active'
            """,
            (user_id,),
        ).fetchone()
        return row is not None

    def _has_org_membership(
        self,
        organization_id: str,
        user_id: str,
        roles: tuple[str, ...] | None = None,
    ) -> bool:
        if roles:
            placeholders = ", ".join("?" for _ in roles)
            row = self.conn.execute(
                f"""
                SELECT 1 FROM memberships
                WHERE organization_id = ? AND user_id = ?
                  AND status = 'active' AND role_id IN ({placeholders})
                """,
                (organization_id, user_id, *roles),
            ).fetchone()
        else:
            row = self.conn.execute(
                """
                SELECT 1 FROM memberships
                WHERE organization_id = ? AND user_id = ? AND status = 'active'
                """,
                (organization_id, user_id),
            ).fetchone()
        return row is not None

    def _assert_draft_access(self, draft_id: str, user_id: str) -> tuple[Any, ...]:
        row = self.conn.execute(
            """
            SELECT id, vehicle_id, owner_user_id, organization_id, title, status,
                   asking_price_minor, currency_code, selected_template_id,
                   notes, auto_saved_at, created_at, updated_at,
                   no_damages_declared, front_tires_condition, rear_tires_condition,
                   wizard_step, revision, idempotency_key, wizard_payload_json,
                   identity_resolution_status, identity_mismatch_json
            FROM listing_drafts
            WHERE id = ?
            """,
            (draft_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Listing draft not found.")
        owner_id = str(row[2])
        org_id = str(row[3]) if row[3] is not None else None
        if owner_id == user_id or self._is_admin(user_id):
            return tuple(row)
        if org_id and self._has_org_membership(org_id, user_id):
            return tuple(row)
        raise PermissionDeniedError("You do not have access to this AutoStudio draft.")

    def _record_status_history(
        self,
        draft_id: str,
        from_status: str | None,
        to_status: str,
        actor_user_id: str,
        reason: str,
    ) -> None:
        self.conn.execute(
            """
            INSERT INTO listing_draft_status_history (
                id, draft_id, from_status, to_status, actor_user_id, reason, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (str(uuid4()), draft_id, from_status, to_status, actor_user_id, reason, _utc_now()),
        )

    def _resolve_credit_owner(
        self, user_id: str, organization_id: str | None
    ) -> tuple[str, str]:
        if organization_id:
            if not self._has_org_membership(organization_id, user_id) and not self._is_admin(
                user_id
            ):
                raise PermissionDeniedError("No active membership in organization.")
            return ("organization", organization_id)
        return ("user", user_id)

    def get_or_create_credit_account(
        self, user_id: str, organization_id: str | None = None
    ) -> CreditAccountRead:
        owner_type, owner_id = self._resolve_credit_owner(user_id, organization_id)
        row = self.conn.execute(
            """
            SELECT id, owner_type, owner_id, available_credits, reserved_credits, is_sandbox
            FROM credit_accounts
            WHERE owner_type = ? AND owner_id = ?
            """,
            (owner_type, owner_id),
        ).fetchone()

        if row is None:
            account_id = str(uuid4())
            now = _utc_now()
            grant_key = f"grant:{owner_type}:{owner_id}"

            def _init_account() -> None:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO credit_accounts (
                        id, owner_type, owner_id, available_credits, reserved_credits,
                        is_sandbox, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, 0, 1, ?, ?)
                    """,
                    (account_id, owner_type, owner_id, INITIAL_SANDBOX_CREDITS, now, now),
                )
                acct_row = self.conn.execute(
                    "SELECT id FROM credit_accounts WHERE owner_type = ? AND owner_id = ?",
                    (owner_type, owner_id),
                ).fetchone()
                real_id = str(acct_row[0]) if acct_row else account_id
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO credit_ledger (
                        id, account_id, reservation_id, entry_type,
                        delta_available, delta_reserved,
                        balance_available_after, balance_reserved_after,
                        idempotency_key, description, created_at
                    ) VALUES (?, ?, NULL, 'sandbox_grant', ?, 0, ?, 0, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        real_id,
                        INITIAL_SANDBOX_CREDITS,
                        INITIAL_SANDBOX_CREDITS,
                        grant_key,
                        "Saldo inicial sandbox AutoStudio (Etapa 05 — sem cobrança real)",
                        now,
                    ),
                )
                self.conn.commit()

            run_with_lock_retry(_init_account)
            row = self.conn.execute(
                """
                SELECT id, owner_type, owner_id, available_credits, reserved_credits, is_sandbox
                FROM credit_accounts
                WHERE owner_type = ? AND owner_id = ?
                """,
                (owner_type, owner_id),
            ).fetchone()

        account_id = str(row[0])
        ledger_rows = self.conn.execute(
            """
            SELECT id, entry_type, delta_available, delta_reserved,
                   balance_available_after, balance_reserved_after, description, created_at
            FROM credit_ledger
            WHERE account_id = ?
            ORDER BY created_at DESC, rowid DESC
            LIMIT 20
            """,
            (account_id,),
        ).fetchall()

        return CreditAccountRead(
            id=account_id,
            ownerType=str(row[1]),
            ownerId=str(row[2]),
            availableCredits=int(row[3]),
            reservedCredits=int(row[4]),
            isSandbox=bool(row[5]),
            recentLedger=[
                CreditLedgerEntryRead(
                    id=str(lr[0]),
                    entryType=str(lr[1]),
                    deltaAvailable=int(lr[2]),
                    deltaReserved=int(lr[3]),
                    balanceAvailableAfter=int(lr[4]),
                    balanceReservedAfter=int(lr[5]),
                    description=str(lr[6]),
                    createdAt=str(lr[7]),
                )
                for lr in ledger_rows
            ],
        )

    def list_showroom_templates(self, body_style: str | None = None) -> list[ShowroomTemplateRead]:
        self.ensure_catalog_seeded()
        rows = self.conn.execute(
            """
            SELECT id, slug, name_pt, name_es, category_tags_json, supported_angles_json,
                   palette_top_hex, palette_bottom_hex, floor_hex, accent_hex, license_status
            FROM showroom_templates
            WHERE is_active = 1
            ORDER BY rowid ASC
            """
        ).fetchall()
        normalized_style = body_style.strip().lower() if body_style else None
        items: list[ShowroomTemplateRead] = []
        for row in rows:
            tags = [str(tag) for tag in json.loads(str(row[4]))]
            angles = [str(ang) for ang in json.loads(str(row[5]))]
            recommended = bool(
                normalized_style and (normalized_style in tags or "all" in tags)
            )
            items.append(
                ShowroomTemplateRead(
                    id=str(row[0]),
                    slug=str(row[1]),
                    namePt=str(row[2]),
                    nameEs=str(row[3]),
                    categoryTags=tags,
                    supportedAngles=angles,
                    paletteTopHex=str(row[6]),
                    paletteBottomHex=str(row[7]),
                    floorHex=str(row[8]),
                    accentHex=str(row[9]),
                    licenseStatus=str(row[10]),
                    isRecommended=recommended,
                )
            )
        items.sort(key=lambda item: (0 if item.is_recommended else 1))
        return items

    def upsert_showroom_branding(
        self, user_id: str, org_id: str, payload: ShowroomBrandingUpsertRequest
    ) -> ShowroomBrandingRead:
        if not self._has_org_membership(org_id, user_id, roles=("owner", "manager")) and not (
            self._is_admin(user_id)
        ):
            raise PermissionDeniedError("Organization owner or manager role is required.")
        org_row = self.conn.execute(
            "SELECT id FROM organizations WHERE id = ?",
            (org_id,),
        ).fetchone()
        if org_row is None:
            raise ResourceNotFoundError("Organization not found.")

        now = _utc_now()
        existing = self.conn.execute(
            "SELECT id FROM showroom_branding WHERE organization_id = ?",
            (org_id,),
        ).fetchone()
        branding_id = str(existing[0]) if existing else str(uuid4())

        def _save() -> None:
            if existing:
                self.conn.execute(
                    """
                    UPDATE showroom_branding
                    SET brand_label = ?, primary_color_hex = ?, accent_color_hex = ?,
                        logo_text_override = ?, updated_by_user_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        payload.brand_label.strip(),
                        payload.primary_color_hex,
                        payload.accent_color_hex,
                        payload.logo_text_override,
                        user_id,
                        now,
                        branding_id,
                    ),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO showroom_branding (
                        id, organization_id, brand_label, primary_color_hex,
                        accent_color_hex, logo_text_override, updated_by_user_id, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        branding_id,
                        org_id,
                        payload.brand_label.strip(),
                        payload.primary_color_hex,
                        payload.accent_color_hex,
                        payload.logo_text_override,
                        user_id,
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_save)
        return ShowroomBrandingRead(
            id=branding_id,
            organizationId=org_id,
            brandLabel=payload.brand_label.strip(),
            primaryColorHex=payload.primary_color_hex,
            accentColorHex=payload.accent_color_hex,
            logoTextOverride=payload.logo_text_override,
            updatedAt=now,
        )

    def list_capture_steps(self) -> list[PhotoCaptureStepRead]:
        self.ensure_catalog_seeded()
        rows = self.conn.execute(
            """
            SELECT code, sort_order, is_required, angle_group,
                   title_pt, title_es, guide_pt, guide_es, silhouette_key
            FROM photo_capture_steps
            ORDER BY sort_order ASC
            """
        ).fetchall()
        return [
            PhotoCaptureStepRead(
                code=str(r[0]),
                sortOrder=int(r[1]),
                isRequired=bool(r[2]),
                angleGroup=str(r[3]),
                titlePt=str(r[4]),
                titleEs=str(r[5]),
                guidePt=str(r[6]),
                guideEs=str(r[7]),
                silhouetteKey=str(r[8]),
            )
            for r in rows
        ]

    def _load_draft_vehicle_summary(
        self, vehicle_id: str, draft_id: str | None = None
    ) -> DraftVehicleSummaryRead | None:
        row = self.conn.execute(
            """
            SELECT v.id, v.status, v.configuration_id, v.manufacture_year, v.model_year,
                   v.origin_market_code, v.sale_country_code, v.steering_position,
                   v.steering_conversion_status, v.exterior_color, v.interior_color,
                   v.current_odometer_km, v.odometer_unit,
                   vi.identifier_type, vi.masked_value,
                   mk.name, vm.name, trm.name
            FROM vehicles v
            LEFT JOIN vehicle_identifiers vi ON vi.vehicle_id = v.id
            LEFT JOIN vehicle_configurations vc ON vc.id = v.configuration_id
            LEFT JOIN trims trm ON trm.id = vc.trim_id
            LEFT JOIN model_years my ON my.id = trm.model_year_id
            LEFT JOIN generations gen ON gen.id = my.generation_id
            LEFT JOIN vehicle_models vm ON vm.id = gen.model_id
            LEFT JOIN makes mk ON mk.id = vm.make_id
            WHERE v.id = ?
            """,
            (vehicle_id,),
        ).fetchone()
        if row is None:
            return None
        masked_plate: str | None = None
        if draft_id:
            plate_row = self.conn.execute(
                """
                SELECT masked_value FROM vehicle_attribute_observations
                WHERE vehicle_id = ? AND attribute_key = 'plate' AND source_id = ?
                ORDER BY recorded_at DESC LIMIT 1
                """,
                (vehicle_id, draft_id),
            ).fetchone()
            if plate_row and plate_row[0]:
                masked_plate = str(plate_row[0])
        cfg_summary = f"{row[15]} {row[16]} · {row[17]}" if row[15] else None
        has_identifier = row[14] is not None
        odo_unit = "mi" if str(row[12] or "km") == "mi" else "km"
        return DraftVehicleSummaryRead(
            id=str(row[0]),
            status=str(row[1]),
            configurationId=str(row[2]) if row[2] is not None else None,
            configurationSummary=cfg_summary,
            manufactureYear=int(row[3]),
            modelYear=int(row[4]),
            originMarketCode=str(row[5]),
            saleCountryCode=str(row[6]),
            steeringPosition=str(row[7]),
            steeringConversionStatus=str(row[8]),
            exteriorColor=str(row[9]) if row[9] is not None else None,
            interiorColor=str(row[10]) if row[10] is not None else None,
            currentOdometerKm=int(row[11]) if row[11] is not None else None,
            odometerUnit=odo_unit,
            identifierType=str(row[13]) if row[13] is not None else None,
            hasIdentifier=has_identifier,
            maskedIdentifier=str(row[14]) if has_identifier else "VIN/chassi pendente",
            maskedPlate=masked_plate,
        )

    def _load_draft_cover_thumbnail(self, draft_id: str) -> str | None:
        row = self.conn.execute(
            """
            SELECT mv.id
            FROM media_versions mv
            JOIN media_assets ma ON ma.id = mv.media_asset_id
            LEFT JOIN photo_capture_steps pcs ON pcs.code = ma.capture_step_code
            WHERE ma.draft_id = ?
              AND ma.upload_status = 'uploaded'
              AND mv.version_kind != 'original_private'
            ORDER BY CASE WHEN ma.capture_step_code = 'damages' THEN 1 ELSE 0 END ASC,
                     COALESCE(pcs.sort_order, 999) ASC,
                     mv.created_at ASC
            LIMIT 1
            """,
            (draft_id,),
        ).fetchone()
        return f"/api/v1/media/versions/{row[0]}/content" if row and row[0] else None

    def _row_to_draft_summary(self, row: tuple[Any, ...]) -> DraftSummaryRead:
        created_at_str = str(row[11])
        draft_id = str(row[0])
        vehicle_id = str(row[1])
        wizard_payload: dict[str, Any] | None = None
        if len(row) > 19 and row[19]:
            try:
                parsed = json.loads(str(row[19]))
                if isinstance(parsed, dict):
                    wizard_payload = parsed
            except (ValueError, TypeError):
                wizard_payload = None
        identity_mismatch: dict[str, Any] | None = None
        if len(row) > 21 and row[21]:
            try:
                parsed_m = json.loads(str(row[21]))
                if isinstance(parsed_m, dict):
                    identity_mismatch = parsed_m
            except (ValueError, TypeError):
                identity_mismatch = None
        return DraftSummaryRead(
            id=draft_id,
            vehicleId=vehicle_id,
            ownerUserId=str(row[2]),
            organizationId=str(row[3]) if row[3] is not None else None,
            title=str(row[4]),
            status=str(row[5]),
            askingPriceMinor=int(row[6]) if row[6] is not None else None,
            currencyCode=row[7],
            selectedTemplateId=str(row[8]) if row[8] is not None else None,
            notes=str(row[9]) if row[9] is not None else None,
            noDamagesDeclared=bool(row[13]) if len(row) > 13 and row[13] is not None else False,
            frontTiresCondition=(
                str(row[14]) if len(row) > 14 and row[14] is not None else None
            ),
            rearTiresCondition=(
                str(row[15]) if len(row) > 15 and row[15] is not None else None
            ),
            wizardStep=int(row[16]) if len(row) > 16 and row[16] is not None else 1,
            revision=int(row[17]) if len(row) > 17 and row[17] is not None else 1,
            wizardPayload=wizard_payload,
            identityResolutionStatus=(
                str(row[20]) if len(row) > 20 and row[20] is not None else "pending"
            ),
            identityMismatch=identity_mismatch,
            coverThumbnailUrl=self._load_draft_cover_thumbnail(draft_id),
            vehicleSummary=self._load_draft_vehicle_summary(vehicle_id, draft_id),
            autoSavedAt=str(row[10]),
            createdAt=created_at_str,
            updatedAt=str(row[12]),
            expiresAt=_compute_draft_expires_at(created_at_str),
        )

    def _delete_drafts_and_orphan_vehicles(
        self, draft_rows: list[tuple[str, str]]
    ) -> tuple[int, int]:
        if not draft_rows:
            return 0, 0

        draft_ids = [did for did, _ in draft_rows]
        candidate_vehicle_ids = {vid for _, vid in draft_rows}

        def _delete() -> int:
            for did in draft_ids:
                doc_keys = self.conn.execute(
                    "SELECT storage_key FROM vehicle_documents "
                    "WHERE draft_id = ? AND listing_id IS NULL",
                    (did,),
                ).fetchall()
                for dk in doc_keys:
                    if dk[0]:
                        self.conn.execute(
                            "DELETE FROM media_blobs WHERE storage_key = ?", (str(dk[0]),)
                        )
                self.conn.execute(
                    "DELETE FROM vehicle_documents WHERE draft_id = ? AND listing_id IS NULL",
                    (did,),
                )
                self.conn.execute("DELETE FROM approvals WHERE draft_id = ?", (did,))
                self.conn.execute("DELETE FROM moderation_cases WHERE draft_id = ?", (did,))
                self.conn.execute(
                    """
                    DELETE FROM media_versions
                    WHERE media_asset_id IN (SELECT id FROM media_assets WHERE draft_id = ?)
                    """,
                    (did,),
                )
                self.conn.execute("DELETE FROM processing_jobs WHERE draft_id = ?", (did,))
                self.conn.execute("DELETE FROM media_assets WHERE draft_id = ?", (did,))
                self.conn.execute(
                    """
                    DELETE FROM presale_recommendations
                    WHERE report_id IN (SELECT id FROM presale_reports WHERE draft_id = ?)
                    """,
                    (did,),
                )
                self.conn.execute("DELETE FROM presale_reports WHERE draft_id = ?", (did,))
                self.conn.execute(
                    "DELETE FROM listing_draft_status_history WHERE draft_id = ?", (did,)
                )
                self.conn.execute("DELETE FROM listing_drafts WHERE id = ?", (did,))

            removed_vehicles = 0
            for vid in candidate_vehicle_ids:
                veh_status_row = self.conn.execute(
                    "SELECT status, owner_user_id FROM vehicles WHERE id = ?", (vid,)
                ).fetchone()
                if veh_status_row is None:
                    continue
                veh_status = str(veh_status_row[0] or "")
                # Nunca apaga veículo canônico vinculado a auditoria/consentimento/observação
                has_ref = False
                for table_name, col_name in _VEHICLE_REF_CHECKS:
                    row = self.conn.execute(
                        f"SELECT 1 FROM {table_name} WHERE {col_name} = ? LIMIT 1",
                        (vid,),
                    ).fetchone()
                    if row is not None:
                        has_ref = True
                        break
                if not has_ref and veh_status == "registered":
                    for protected_tbl, protected_col in (
                        ("consent_records", "vehicle_id"),
                        ("vehicle_identity_audit", "canonical_vehicle_id"),
                        ("vehicle_attribute_observations", "vehicle_id"),
                    ):
                        prow = self.conn.execute(
                            f"SELECT 1 FROM {protected_tbl} WHERE {protected_col} = ? LIMIT 1",
                            (vid,),
                        ).fetchone()
                        if prow is not None:
                            has_ref = True
                            break
                if not has_ref:
                    self.conn.execute("DELETE FROM vehicles WHERE id = ?", (vid,))
                    removed_vehicles += 1

            self.conn.commit()
            return removed_vehicles

        purged_vehicles = run_with_lock_retry(_delete)
        return len(draft_ids), purged_vehicles

    def purge_expired_drafts(self, owner_user_id: str | None = None) -> tuple[int, int]:
        cutoff_iso = (
            (datetime.now(UTC) - timedelta(hours=DRAFT_RETENTION_HOURS))
            .isoformat()
            .replace("+00:00", "Z")
        )
        if owner_user_id is not None:
            expired_rows = self.conn.execute(
                """
                SELECT d.id, d.vehicle_id
                FROM listing_drafts d
                WHERE d.status != 'published'
                  AND d.created_at < ?
                  AND d.owner_user_id = ?
                  AND NOT EXISTS (SELECT 1 FROM listings l WHERE l.draft_id = d.id)
                """,
                (cutoff_iso, owner_user_id),
            ).fetchall()
        else:
            expired_rows = self.conn.execute(
                """
                SELECT d.id, d.vehicle_id
                FROM listing_drafts d
                WHERE d.status != 'published'
                  AND d.created_at < ?
                  AND NOT EXISTS (SELECT 1 FROM listings l WHERE l.draft_id = d.id)
                """,
                (cutoff_iso,),
            ).fetchall()

        if not expired_rows:
            return 0, 0

        return self._delete_drafts_and_orphan_vehicles(
            [(str(r[0]), str(r[1])) for r in expired_rows]
        )

    def delete_draft(self, user_id: str, draft_id: str) -> DraftDeleteRead:
        draft_row = self._assert_draft_access(draft_id, user_id)
        if str(draft_row[5]) == "published":
            raise BusinessRuleError("Não é possível apagar um rascunho já publicado.")
        listing_row = self.conn.execute(
            "SELECT 1 FROM listings WHERE draft_id = ? LIMIT 1",
            (draft_id,),
        ).fetchone()
        if listing_row is not None:
            raise BusinessRuleError("Não é possível apagar um rascunho já publicado.")

        _, purged_vehicles = self._delete_drafts_and_orphan_vehicles(
            [(str(draft_row[0]), str(draft_row[1]))]
        )
        return DraftDeleteRead(
            deletedDraftId=draft_id,
            deletedVehicle=purged_vehicles > 0,
        )

    def create_draft(self, user_id: str, payload: DraftCreateRequest) -> DraftSummaryRead:
        self.ensure_catalog_seeded()

        # Idempotência para criação de rascunho em retries / autosave inicial
        if payload.idempotency_key:
            existing_idem = self.conn.execute(
                """
                SELECT id FROM listing_drafts
                WHERE owner_user_id = ? AND idempotency_key = ?
                LIMIT 1
                """,
                (user_id, payload.idempotency_key),
            ).fetchone()
            if existing_idem is not None:
                row = self._assert_draft_access(str(existing_idem[0]), user_id)
                return self._row_to_draft_summary(row)

        tpl_id = payload.selected_template_id or "tpl-neutral-studio"
        tpl_row = self.conn.execute(
            "SELECT id FROM showroom_templates WHERE id = ? AND is_active = 1",
            (tpl_id,),
        ).fetchone()
        if tpl_row is None:
            raise BusinessRuleError("Selected showroom template does not exist.")

        veh_id: str | None = payload.vehicle_id
        veh_org: str | None = payload.organization_id

        if veh_id is not None:
            veh_row = self.conn.execute(
                "SELECT id, owner_user_id, organization_id FROM vehicles WHERE id = ?",
                (veh_id,),
            ).fetchone()
            if veh_row is None:
                raise ResourceNotFoundError("Physical vehicle not found.")
            veh_owner = str(veh_row[1])
            veh_org = str(veh_row[2]) if veh_row[2] is not None else None
            if veh_owner != user_id and not (
                veh_org and self._has_org_membership(veh_org, user_id)
            ):
                raise PermissionDeniedError("You do not have permission for this vehicle.")
        elif veh_org is not None and not self._has_org_membership(veh_org, user_id):
            raise PermissionDeniedError("No active membership in organization.")

        draft_id = str(uuid4())
        now = _utc_now()
        current_year = datetime.now(UTC).year
        mfg_year = payload.manufacture_year or current_year
        mdl_year = payload.model_year or mfg_year
        wizard_payload_json = (
            json.dumps(payload.wizard_payload, ensure_ascii=False)
            if payload.wizard_payload is not None
            else None
        )
        initial_res_status = "resolved_existing" if veh_id is not None else "pending"

        def _insert() -> str:
            target_veh_id = veh_id
            if target_veh_id is None:
                target_veh_id = VehicleIdentityResolver(self.conn).create_provisional_vehicle(
                    ProvisionalVehicleInput(
                        owner_user_id=user_id,
                        organization_id=veh_org,
                        configuration_id=payload.configuration_id,
                        manufacture_year=mfg_year,
                        model_year=mdl_year,
                        origin_market_code=payload.origin_market_code,
                        sale_country_code=payload.sale_country_code,
                        steering_position=payload.steering_position,
                        steering_conversion_status=payload.steering_conversion_status,
                        exterior_color=payload.exterior_color,
                        interior_color=payload.interior_color,
                        current_odometer_km=payload.current_odometer_km,
                        odometer_unit=payload.odometer_unit,
                    ),
                    commit=False,
                )

            self.conn.execute(
                """
                INSERT INTO listing_drafts (
                    id, vehicle_id, owner_user_id, organization_id, title, status,
                    asking_price_minor, currency_code, selected_template_id,
                    notes, no_damages_declared, front_tires_condition, rear_tires_condition,
                    wizard_step, revision, idempotency_key, wizard_payload_json,
                    identity_resolution_status, identity_mismatch_json,
                    auto_saved_at, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, 0, NULL, NULL,
                    ?, 1, ?, ?, ?, NULL, ?, ?, ?
                )
                """,
                (
                    draft_id,
                    target_veh_id,
                    user_id,
                    veh_org,
                    payload.title.strip(),
                    payload.asking_price_minor,
                    payload.currency_code,
                    tpl_id,
                    payload.notes,
                    payload.wizard_step,
                    payload.idempotency_key,
                    wizard_payload_json,
                    initial_res_status,
                    now,
                    now,
                    now,
                ),
            )
            self._record_status_history(draft_id, None, "draft", user_id, "draft_created")
            self.conn.commit()
            return target_veh_id

        resolved_vehicle_id = run_with_lock_retry(_insert)
        self.get_or_create_credit_account(user_id, veh_org)
        return self._row_to_draft_summary(
            (
                draft_id,
                resolved_vehicle_id,
                user_id,
                veh_org,
                payload.title.strip(),
                "draft",
                payload.asking_price_minor,
                payload.currency_code,
                tpl_id,
                payload.notes,
                now,
                now,
                now,
                0,
                None,
                None,
                payload.wizard_step,
                1,
                payload.idempotency_key,
                wizard_payload_json,
                initial_res_status,
                None,
            )
        )

    def list_drafts(self, user_id: str) -> list[DraftSummaryRead]:
        try:
            self.purge_expired_drafts(owner_user_id=user_id)
        except Exception:
            # Limpeza de expirados nunca deve impedir a listagem de rascunhos ativos
            pass
        rows = self.conn.execute(
            """
            SELECT DISTINCT d.id, d.vehicle_id, d.owner_user_id, d.organization_id, d.title,
                   d.status, d.asking_price_minor, d.currency_code, d.selected_template_id,
                   d.notes, d.auto_saved_at, d.created_at, d.updated_at,
                   d.no_damages_declared, d.front_tires_condition, d.rear_tires_condition,
                   d.wizard_step, d.revision, d.idempotency_key, d.wizard_payload_json,
                   d.identity_resolution_status, d.identity_mismatch_json
            FROM listing_drafts d
            LEFT JOIN memberships m
              ON m.organization_id = d.organization_id
             AND m.user_id = ? AND m.status = 'active'
            WHERE d.owner_user_id = ? OR m.user_id IS NOT NULL
            ORDER BY d.updated_at DESC
            """,
            (user_id, user_id),
        ).fetchall()
        return [self._row_to_draft_summary(tuple(r)) for r in rows]

    def update_draft(
        self, user_id: str, draft_id: str, payload: DraftUpdateRequest
    ) -> DraftSummaryRead:
        current = self._assert_draft_access(draft_id, user_id)
        current_revision = int(current[17]) if len(current) > 17 and current[17] is not None else 1
        if payload.expected_revision is not None and payload.expected_revision != current_revision:
            raise DraftRevisionConflictError(current_revision)
        current_status = str(current[5])
        next_status = current_status

        if payload.status is not None and payload.status != current_status:
            if payload.status in BLOCKED_STAGE05_STATUSES:
                raise BusinessRuleError(
                    "Direct publication is blocked until Stage 06/07 package & approval gate."
                )
            if payload.status not in ALLOWED_DRAFT_STATUSES:
                raise BusinessRuleError(f"Unsupported draft status: {payload.status}.")
            if payload.status == "ready":
                open_cases = self.conn.execute(
                    """
                    SELECT COUNT(*) FROM moderation_cases
                    WHERE draft_id = ? AND status IN ('open', 'split_suggested', 'rejected')
                    """,
                    (draft_id,),
                ).fetchone()
                if open_cases and int(open_cases[0]) > 0:
                    raise BusinessRuleError(
                        "Cannot mark draft ready while moderation cases remain unresolved."
                    )
                approved_cnt = self.conn.execute(
                    """
                    SELECT COUNT(*) FROM media_versions v
                    JOIN media_assets a ON a.id = v.media_asset_id
                    WHERE a.draft_id = ?
                      AND v.version_kind != 'original_private'
                      AND v.approval_status = 'approved'
                    """,
                    (draft_id,),
                ).fetchone()
                if not approved_cnt or int(approved_cnt[0]) == 0:
                    raise BusinessRuleError(
                        "At least one approved public image version is required before ready."
                    )
            next_status = payload.status

        if payload.selected_template_id is not None:
            tpl_ok = self.conn.execute(
                "SELECT 1 FROM showroom_templates WHERE id = ? AND is_active = 1",
                (payload.selected_template_id,),
            ).fetchone()
            if tpl_ok is None:
                raise BusinessRuleError("Selected showroom template does not exist.")

        now = _utc_now()
        title = payload.title.strip() if payload.title is not None else str(current[4])
        asking_price = (
            payload.asking_price_minor
            if "asking_price_minor" in payload.model_fields_set
            else (int(current[6]) if current[6] is not None else None)
        )
        currency = payload.currency_code or current[7]
        tpl_id = (
            payload.selected_template_id
            if payload.selected_template_id is not None
            else (str(current[8]) if current[8] is not None else None)
        )
        notes = (
            payload.notes
            if "notes" in payload.model_fields_set
            else (str(current[9]) if current[9] is not None else None)
        )
        cur_no_damages = (
            bool(current[13]) if len(current) > 13 and current[13] is not None else False
        )
        if (
            "no_damages_declared" in payload.model_fields_set
            and payload.no_damages_declared is True
        ):
            dmg_cnt_row = self.conn.execute(
                """
                SELECT COUNT(*) FROM media_assets
                WHERE draft_id = ? AND capture_step_code = 'damages'
                  AND upload_status = 'uploaded'
                """,
                (draft_id,),
            ).fetchone()
            if dmg_cnt_row and int(dmg_cnt_row[0]) > 0:
                raise BusinessRuleError(
                    "Exclua as fotos de avarias antes de declarar ausência de defeitos."
                )
        next_no_damages = (
            bool(payload.no_damages_declared)
            if "no_damages_declared" in payload.model_fields_set
            and payload.no_damages_declared is not None
            else cur_no_damages
        )
        cur_front_tires = (
            str(current[14]) if len(current) > 14 and current[14] is not None else None
        )
        cur_rear_tires = (
            str(current[15]) if len(current) > 15 and current[15] is not None else None
        )
        next_front_tires = (
            payload.front_tires_condition
            if "front_tires_condition" in payload.model_fields_set
            else cur_front_tires
        )
        next_rear_tires = (
            payload.rear_tires_condition
            if "rear_tires_condition" in payload.model_fields_set
            else cur_rear_tires
        )

        next_wizard_step = (
            payload.wizard_step
            if payload.wizard_step is not None
            else (int(current[16]) if len(current) > 16 and current[16] is not None else 1)
        )
        next_wizard_payload_json = (
            json.dumps(payload.wizard_payload, ensure_ascii=False)
            if "wizard_payload" in payload.model_fields_set and payload.wizard_payload is not None
            else (
                None
                if "wizard_payload" in payload.model_fields_set and payload.wizard_payload is None
                else (str(current[19]) if len(current) > 19 and current[19] is not None else None)
            )
        )
        next_revision = current_revision + 1
        linked_vehicle_id = str(current[1])

        def _update() -> None:
            self.conn.execute(
                """
                UPDATE listing_drafts
                SET title = ?, status = ?, asking_price_minor = ?, currency_code = ?,
                    selected_template_id = ?, notes = ?, no_damages_declared = ?,
                    front_tires_condition = ?, rear_tires_condition = ?,
                    wizard_step = ?, revision = ?, wizard_payload_json = ?,
                    auto_saved_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    title,
                    next_status,
                    asking_price,
                    currency,
                    tpl_id,
                    notes,
                    1 if next_no_damages else 0,
                    next_front_tires,
                    next_rear_tires,
                    next_wizard_step,
                    next_revision,
                    next_wizard_payload_json,
                    now,
                    now,
                    draft_id,
                ),
            )
            # Sincroniza campos básicos apenas se o veículo vinculado ainda for provisório
            veh_fields_touched = payload.model_fields_set.intersection(
                {
                    "configuration_id",
                    "manufacture_year",
                    "model_year",
                    "origin_market_code",
                    "sale_country_code",
                    "steering_position",
                    "steering_conversion_status",
                    "exterior_color",
                    "interior_color",
                    "current_odometer_km",
                    "odometer_unit",
                }
            )
            if veh_fields_touched:
                veh_row = self.conn.execute(
                    """
                    SELECT status, configuration_id, manufacture_year, model_year,
                           origin_market_code, sale_country_code, steering_position,
                           steering_conversion_status, exterior_color, interior_color,
                           current_odometer_km, odometer_unit
                    FROM vehicles WHERE id = ?
                    """,
                    (linked_vehicle_id,),
                ).fetchone()
                if veh_row is not None and str(veh_row[0]) == "provisional_draft":
                    v_cfg = (
                        payload.configuration_id
                        if "configuration_id" in payload.model_fields_set
                        else veh_row[1]
                    )
                    v_mfg = (
                        payload.manufacture_year
                        if payload.manufacture_year is not None
                        else int(veh_row[2])
                    )
                    v_mdl = (
                        payload.model_year
                        if payload.model_year is not None
                        else int(veh_row[3])
                    )
                    v_org_mkt = (
                        payload.origin_market_code
                        if payload.origin_market_code is not None
                        else str(veh_row[4])
                    )
                    v_sale_cc = (
                        payload.sale_country_code
                        if payload.sale_country_code is not None
                        else str(veh_row[5])
                    )
                    v_steer = (
                        payload.steering_position
                        if payload.steering_position is not None
                        else str(veh_row[6])
                    )
                    v_conv = (
                        payload.steering_conversion_status
                        if payload.steering_conversion_status is not None
                        else str(veh_row[7])
                    )
                    v_ext = (
                        payload.exterior_color
                        if "exterior_color" in payload.model_fields_set
                        else veh_row[8]
                    )
                    v_int = (
                        payload.interior_color
                        if "interior_color" in payload.model_fields_set
                        else veh_row[9]
                    )
                    v_odo_unit = (
                        payload.odometer_unit
                        if payload.odometer_unit is not None
                        else str(veh_row[11] or "km")
                    )
                    if "current_odometer_km" in payload.model_fields_set:
                        v_odo_km = (
                            normalize_odometer_km(payload.current_odometer_km, v_odo_unit)
                            if payload.current_odometer_km is not None
                            else None
                        )
                    else:
                        v_odo_km = veh_row[10]
                    self.conn.execute(
                        """
                        UPDATE vehicles
                        SET configuration_id = ?, manufacture_year = ?, model_year = ?,
                            origin_market_code = ?, sale_country_code = ?, steering_position = ?,
                            steering_conversion_status = ?, exterior_color = ?, interior_color = ?,
                            current_odometer_km = ?, odometer_unit = ?, updated_at = ?
                        WHERE id = ? AND status = 'provisional_draft'
                        """,
                        (
                            v_cfg,
                            v_mfg,
                            v_mdl,
                            v_org_mkt,
                            v_sale_cc,
                            v_steer,
                            v_conv,
                            v_ext,
                            v_int,
                            v_odo_km,
                            v_odo_unit,
                            now,
                            linked_vehicle_id,
                        ),
                    )
            if next_status != current_status:
                self._record_status_history(
                    draft_id,
                    current_status,
                    next_status,
                    user_id,
                    payload.transition_reason or "manual_draft_update",
                )
            self.conn.commit()

        run_with_lock_retry(_update)
        updated = self._assert_draft_access(draft_id, user_id)
        return self._row_to_draft_summary(updated)

    def resolve_draft_identity(
        self,
        user_id: str,
        draft_id: str,
        payload: DraftIdentityResolutionRequest,
    ) -> DraftIdentityResolutionRead:
        self._assert_draft_access(draft_id, user_id)
        result = VehicleIdentityResolver(self.conn).resolve_draft_identity(
            user_id=user_id,
            draft_id=draft_id,
            identifier_type=payload.identifier_type,
            identifier_value=payload.identifier_value,
            plate_value=payload.plate_value,
            plate_country_code=payload.plate_country_code,
            confirm_mismatch=payload.confirm_mismatch,
            apply_canonical_attributes=payload.apply_canonical_attributes,
        )
        return DraftIdentityResolutionRead.model_validate(result)

    def _delete_media_asset_tx(self, draft_id: str, asset_id: str) -> None:
        active_job = self.conn.execute(
            """
            SELECT 1 FROM processing_jobs
            WHERE media_asset_id = ? AND status IN ('queued', 'running')
            LIMIT 1
            """,
            (asset_id,),
        ).fetchone()
        if active_job is not None:
            raise BusinessRuleError(
                "Aguarde a conclusão do processamento em andamento antes de "
                "substituir ou excluir esta foto."
            )

        published_ref = self.conn.execute(
            """
            SELECT 1 FROM listing_media
            WHERE media_version_id IN (
                SELECT id FROM media_versions WHERE media_asset_id = ?
            )
            LIMIT 1
            """,
            (asset_id,),
        ).fetchone()
        if published_ref is not None:
            raise BusinessRuleError(
                "Não é possível excluir uma foto vinculada a anúncio publicado."
            )

        storage_keys: list[str] = []
        asset_key_row = self.conn.execute(
            "SELECT storage_key FROM media_assets WHERE id = ? AND draft_id = ?",
            (asset_id, draft_id),
        ).fetchone()
        if asset_key_row and asset_key_row[0]:
            storage_keys.append(str(asset_key_row[0]))
        for vrow in self.conn.execute(
            "SELECT storage_key FROM media_versions WHERE media_asset_id = ?",
            (asset_id,),
        ).fetchall():
            if vrow[0]:
                storage_keys.append(str(vrow[0]))

        for key in set(storage_keys):
            self.conn.execute("DELETE FROM media_blobs WHERE storage_key = ?", (key,))

        self.conn.execute(
            """
            DELETE FROM approvals
            WHERE media_version_id IN (
                SELECT id FROM media_versions WHERE media_asset_id = ?
            )
            """,
            (asset_id,),
        )
        self.conn.execute(
            "DELETE FROM moderation_cases WHERE media_asset_id = ?",
            (asset_id,),
        )
        self.conn.execute(
            "DELETE FROM processing_jobs WHERE media_asset_id = ?",
            (asset_id,),
        )
        self.conn.execute(
            "DELETE FROM media_versions WHERE media_asset_id = ?",
            (asset_id,),
        )
        self.conn.execute(
            "DELETE FROM media_assets WHERE id = ? AND draft_id = ?",
            (asset_id, draft_id),
        )

    def _reconcile_draft_ready_status_tx(self, draft_id: str, actor_user_id: str) -> str:
        row = self.conn.execute(
            "SELECT status FROM listing_drafts WHERE id = ?",
            (draft_id,),
        ).fetchone()
        if row is None:
            return "draft"
        current_status = str(row[0])
        if current_status != "ready":
            return current_status

        approved_count_row = self.conn.execute(
            """
            SELECT COUNT(*) FROM media_versions v
            JOIN media_assets a ON a.id = v.media_asset_id
            WHERE a.draft_id = ?
              AND v.version_kind != 'original_private'
              AND v.approval_status = 'approved'
            """,
            (draft_id,),
        ).fetchone()
        if approved_count_row and int(approved_count_row[0]) > 0:
            return current_status

        now = _utc_now()
        self.conn.execute(
            """
            UPDATE listing_drafts
            SET status = 'in_preparation', updated_at = ?, auto_saved_at = ?
            WHERE id = ?
            """,
            (now, now, draft_id),
        )
        self._record_status_history(
            draft_id,
            "ready",
            "in_preparation",
            actor_user_id,
            "approved_media_removed",
        )
        return "in_preparation"

    def delete_media_asset(self, user_id: str, asset_id: str) -> MediaAssetDeleteRead:
        asset_row = self.conn.execute(
            "SELECT draft_id FROM media_assets WHERE id = ?",
            (asset_id,),
        ).fetchone()
        if asset_row is None:
            raise ResourceNotFoundError("Media asset not found.")

        draft_id = str(asset_row[0])
        draft_row = self._assert_draft_access(draft_id, user_id)
        if str(draft_row[5]) == "published":
            raise BusinessRuleError("Não é possível excluir fotos de um rascunho já publicado.")
        listing_row = self.conn.execute(
            "SELECT 1 FROM listings WHERE draft_id = ? LIMIT 1",
            (draft_id,),
        ).fetchone()
        if listing_row is not None:
            raise BusinessRuleError("Não é possível excluir fotos de um rascunho já publicado.")

        def _delete() -> str:
            self._delete_media_asset_tx(draft_id, asset_id)
            next_status = self._reconcile_draft_ready_status_tx(draft_id, user_id)
            self.conn.commit()
            return next_status

        next_status = run_with_lock_retry(_delete)
        return MediaAssetDeleteRead(
            deletedAssetId=asset_id,
            draftId=draft_id,
            draftStatus=next_status,
        )

    def create_upload_session(
        self, user_id: str, payload: UploadSessionCreateRequest
    ) -> UploadSessionRead:
        self.ensure_catalog_seeded()
        draft = self._assert_draft_access(payload.draft_id, user_id)
        if str(draft[5]) == "published":
            raise BusinessRuleError("Rascunho já publicado não aceita novos uploads.")

        step_row = self.conn.execute(
            "SELECT code FROM photo_capture_steps WHERE code = ?",
            (payload.capture_step_code,),
        ).fetchone()
        if step_row is None:
            raise BusinessRuleError(f"Unknown capture step code: {payload.capture_step_code}.")

        damage_type: str | None = None
        damage_notes: str | None = None
        damage_markers_json: str | None = None
        damage_repaired = False
        damage_photo_stage: str | None = None
        damage_group_id: str | None = None
        if payload.capture_step_code == "damages":
            candidate_type = payload.damage_type or "other"
            if candidate_type not in ALLOWED_DAMAGE_TYPES:
                raise BusinessRuleError(f"Invalid damage type: {candidate_type}.")
            damage_type = candidate_type
            cleaned_notes = (payload.damage_notes or "").strip()
            damage_notes = cleaned_notes[:MAX_DAMAGE_NOTES_LEN] if cleaned_notes else None
            if payload.damage_markers:
                damage_markers_json = json.dumps(
                    [m.model_dump() for m in payload.damage_markers[:MAX_DAMAGE_MARKERS_PER_ASSET]]
                )
            damage_repaired = bool(payload.damage_repaired)
            req_group_id = (payload.damage_group_id or "").strip() or None
            damage_group_id = req_group_id or str(uuid4())
            if not damage_repaired:
                if payload.damage_photo_stage in ("before", "after"):
                    raise BusinessRuleError(
                        "Avaria não reparada aceita somente uma foto única (sem antes/depois)."
                    )
                damage_photo_stage = "single"
                if req_group_id is not None and not payload.replace_existing:
                    dup_single = self.conn.execute(
                        """
                        SELECT COUNT(*) FROM media_assets
                        WHERE draft_id = ? AND capture_step_code = 'damages'
                          AND damage_group_id = ? AND upload_status = 'uploaded'
                        """,
                        (payload.draft_id, req_group_id),
                    ).fetchone()
                    if dup_single and int(dup_single[0]) > 0:
                        raise BusinessRuleError(
                            "Avaria não reparada permite somente uma foto."
                        )
            else:
                stage = payload.damage_photo_stage or "before"
                if stage not in ("before", "after"):
                    raise BusinessRuleError(
                        "Avaria reparada exige etapa 'before' (antes) ou 'after' (depois)."
                    )
                damage_photo_stage = stage
                if req_group_id is not None and not payload.replace_existing:
                    dup_stage = self.conn.execute(
                        """
                        SELECT COUNT(*) FROM media_assets
                        WHERE draft_id = ? AND capture_step_code = 'damages'
                          AND damage_group_id = ? AND damage_photo_stage = ?
                          AND upload_status = 'uploaded'
                        """,
                        (payload.draft_id, req_group_id, stage),
                    ).fetchone()
                    if dup_stage and int(dup_stage[0]) > 0:
                        raise BusinessRuleError(
                            "Já existe uma foto para esta etapa (antes/depois) desta avaria."
                        )

            dmg_count_row = self.conn.execute(
                """
                SELECT COUNT(*) FROM media_assets
                WHERE draft_id = ? AND capture_step_code = 'damages'
                  AND upload_status = 'uploaded'
                """,
                (payload.draft_id,),
            ).fetchone()
            # Quando substitui uma foto do mesmo grupo/etapa, não bloqueia pelo limite
            replacing_same_slot = False
            if payload.replace_existing and req_group_id is not None:
                slot_row = self.conn.execute(
                    """
                    SELECT COUNT(*) FROM media_assets
                    WHERE draft_id = ? AND capture_step_code = 'damages'
                      AND damage_group_id = ? AND damage_photo_stage = ?
                      AND upload_status = 'uploaded'
                    """,
                    (payload.draft_id, req_group_id, damage_photo_stage),
                ).fetchone()
                replacing_same_slot = bool(slot_row and int(slot_row[0]) > 0)
            if (
                not replacing_same_slot
                and dmg_count_row
                and int(dmg_count_row[0]) >= MAX_DAMAGE_PHOTOS_PER_DRAFT
            ):
                raise BusinessRuleError(
                    f"Limite de {MAX_DAMAGE_PHOTOS_PER_DRAFT} fotos de avarias "
                    "atingido para este rascunho."
                )
        else:
            existing_count_row = self.conn.execute(
                """
                SELECT COUNT(*) FROM media_assets
                WHERE draft_id = ? AND capture_step_code = ?
                  AND upload_status = 'uploaded'
                """,
                (payload.draft_id, payload.capture_step_code),
            ).fetchone()
            if existing_count_row and int(existing_count_row[0]) > 0:
                if not payload.replace_existing:
                    raise BusinessRuleError(
                        "Já existe uma foto enviada para este ângulo. "
                        "Confirme a substituição ou exclua a foto atual."
                    )

        asset_id = str(uuid4())
        now = _utc_now()
        exp_dt = datetime.now(UTC) + timedelta(minutes=15)
        exp_epoch = int(exp_dt.timestamp())
        token = _sign_upload_token(asset_id, user_id, exp_epoch)
        placeholder_key = f"private/drafts/{payload.draft_id}/{asset_id}/pending"

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO media_assets (
                    id, draft_id, vehicle_id, owner_user_id, organization_id,
                    capture_step_code, storage_scope, storage_backend, storage_key,
                    original_filename, mime_type, byte_size, width_px, height_px,
                    sha256_hash, exif_stripped, upload_status, moderation_status,
                    detected_vehicle_count, plate_detected, plate_bbox_json,
                    damage_type, damage_notes, damage_markers_json,
                    damage_repaired, damage_photo_stage, damage_group_id,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'private', 'pending', ?, ?, ?, ?, 0, 0,
                          'pending', 1, 'pending_upload', 'pending', 1, 0, NULL,
                          ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    asset_id,
                    payload.draft_id,
                    str(draft[1]),
                    user_id,
                    str(draft[3]) if draft[3] is not None else None,
                    payload.capture_step_code,
                    placeholder_key,
                    payload.original_filename.strip()[:180],
                    payload.mime_type,
                    payload.expected_byte_size,
                    damage_type,
                    damage_notes,
                    damage_markers_json,
                    1 if damage_repaired else 0,
                    damage_photo_stage,
                    damage_group_id,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        return UploadSessionRead(
            assetId=asset_id,
            draftId=payload.draft_id,
            uploadUrl=f"/api/v1/media/uploads/{asset_id}",
            uploadToken=token,
            expiresAt=exp_dt.isoformat().replace("+00:00", "Z"),
            maxByteSize=8_388_608,
        )

    def complete_media_upload(
        self,
        *,
        user_id: str,
        asset_id: str,
        upload_token: str,
        raw_bytes: bytes,
        plate_detected: bool,
        plate_bbox: tuple[float, float, float, float] | None,
        vehicles_offered_for_sale: int,
        auto_approve: bool = False,
    ) -> MediaAssetRead:
        asset_row = self.conn.execute(
            """
            SELECT id, draft_id, vehicle_id, owner_user_id, organization_id,
                   capture_step_code, original_filename, upload_status,
                   damage_group_id, damage_photo_stage
            FROM media_assets
            WHERE id = ?
            """,
            (asset_id,),
        ).fetchone()
        if asset_row is None:
            raise ResourceNotFoundError("Media upload session not found.")

        draft_id = str(asset_row[1])
        draft = self._assert_draft_access(draft_id, user_id)
        if not _verify_upload_token(asset_id, user_id, upload_token):
            raise PermissionDeniedError("Invalid or expired upload session token.")
        if str(asset_row[7]) == "uploaded":
            raise BusinessRuleError("Upload session has already been completed.")

        try:
            validated = validate_and_strip_exif(raw_bytes)
        except MediaValidationError as exc:
            raise BusinessRuleError(str(exc)) from exc

        ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}[validated.output_format]
        priv_key = f"private/drafts/{draft_id}/{asset_id}/original_private.{ext}"
        priv_backend = self.storage.put_bytes(
            storage_key=priv_key,
            storage_scope="private",
            mime_type=validated.mime_type,
            content=validated.sanitized_bytes,
        )

        anon_res = create_public_anonymized_original(
            validated.sanitized_bytes,
            plate_detected=plate_detected,
            plate_bbox=plate_bbox,
        )
        anon_key = f"private/drafts/{draft_id}/{asset_id}/public_anonymized.webp"
        self.storage.put_bytes(
            storage_key=anon_key,
            storage_scope="private",
            mime_type=anon_res.mime_type,
            content=anon_res.output_bytes,
        )

        now = _utc_now()
        priv_version_id = str(uuid4())
        anon_version_id = str(uuid4())
        mod_status = "split_suggested" if vehicles_offered_for_sale >= 2 else "approved"
        bbox_json = json.dumps(list(plate_bbox)) if plate_bbox else None

        capture_step_code = str(asset_row[5])
        current_damage_group_id = (
            str(asset_row[8]) if len(asset_row) > 8 and asset_row[8] is not None else None
        )
        current_damage_stage = (
            str(asset_row[9]) if len(asset_row) > 9 and asset_row[9] is not None else None
        )

        def _commit_upload() -> None:
            old_rows = self.conn.execute(
                """
                SELECT id, upload_status, damage_group_id, damage_photo_stage FROM media_assets
                WHERE draft_id = ? AND capture_step_code = ? AND id != ?
                """,
                (draft_id, capture_step_code, asset_id),
            ).fetchall()
            if capture_step_code != "damages":
                for old_r in old_rows:
                    self._delete_media_asset_tx(draft_id, str(old_r[0]))
            else:
                for old_r in old_rows:
                    old_status = str(old_r[1])
                    old_group = str(old_r[2]) if old_r[2] is not None else None
                    old_stage = str(old_r[3]) if old_r[3] is not None else None
                    if old_status == "pending_upload" or (
                        current_damage_group_id
                        and old_group == current_damage_group_id
                        and old_stage == current_damage_stage
                    ):
                        self._delete_media_asset_tx(draft_id, str(old_r[0]))

            self.conn.execute(
                """
                UPDATE media_assets
                SET storage_backend = ?, storage_key = ?, mime_type = ?, byte_size = ?,
                    width_px = ?, height_px = ?, sha256_hash = ?, exif_stripped = 1,
                    upload_status = 'uploaded', moderation_status = ?,
                    detected_vehicle_count = ?, plate_detected = ?, plate_bbox_json = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    priv_backend,
                    priv_key,
                    validated.mime_type,
                    validated.byte_size,
                    validated.width_px,
                    validated.height_px,
                    validated.sha256_hash,
                    mod_status,
                    vehicles_offered_for_sale,
                    1 if plate_detected else 0,
                    bbox_json,
                    now,
                    asset_id,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO media_versions (
                    id, media_asset_id, version_kind, template_id, job_id, storage_scope,
                    storage_key, mime_type, byte_size, width_px, height_px, sha256_hash,
                    is_virtual_environment, plate_anonymized, vehicle_preservation_score,
                    approval_status, approved_by_user_id, approved_at, created_at
                ) VALUES (?, ?, 'original_private', NULL, NULL, 'private', ?, ?, ?, ?, ?, ?,
                          0, 0, 10000, 'approved', ?, ?, ?)
                """,
                (
                    priv_version_id,
                    asset_id,
                    priv_key,
                    validated.mime_type,
                    validated.byte_size,
                    validated.width_px,
                    validated.height_px,
                    validated.sha256_hash,
                    user_id,
                    now,
                    now,
                ),
            )
            anon_scope = "public_approved" if auto_approve else "private"
            anon_approval_status = "approved" if auto_approve else "pending_approval"
            self.conn.execute(
                """
                INSERT INTO media_versions (
                    id, media_asset_id, version_kind, template_id, job_id, storage_scope,
                    storage_key, mime_type, byte_size, width_px, height_px, sha256_hash,
                    is_virtual_environment, plate_anonymized, vehicle_preservation_score,
                    approval_status, approved_by_user_id, approved_at, created_at
                ) VALUES (?, ?, 'public_original_anonymized', NULL, NULL, ?,
                          ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
                """,
                (
                    anon_version_id,
                    asset_id,
                    anon_scope,
                    anon_key,
                    anon_res.mime_type,
                    anon_res.byte_size,
                    anon_res.width_px,
                    anon_res.height_px,
                    anon_res.sha256_hash,
                    1 if plate_detected else 0,
                    anon_res.vehicle_preservation_score,
                    anon_approval_status,
                    user_id if auto_approve else None,
                    now if auto_approve else None,
                    now,
                ),
            )
            if auto_approve:
                self.conn.execute(
                    """
                    INSERT INTO approvals (
                        id, draft_id, media_version_id, actor_user_id, decision, notes, created_at
                    ) VALUES (?, ?, ?, ?, 'approved', ?, ?)
                    """,
                    (
                        str(uuid4()),
                        draft_id,
                        anon_version_id,
                        user_id,
                        "auto_approved_on_sell_wizard_upload",
                        now,
                    ),
                )
            if vehicles_offered_for_sale >= 2:
                self.conn.execute(
                    """
                    INSERT INTO moderation_cases (
                        id, draft_id, media_asset_id, case_type, severity, status,
                        summary, suggested_action, reviewed_by_user_id, review_notes,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, 'multi_vehicle_detected', 'warning', 'split_suggested',
                              ?, ?, NULL, NULL, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        draft_id,
                        asset_id,
                        (
                            f"Detectados {vehicles_offered_for_sale} veículos oferecidos na mesma "
                            "imagem. Regra comercial permite apenas uma unidade por anúncio."
                        ),
                        "Separe cada veículo em um rascunho próprio para seguir com a publicação.",
                        now,
                        now,
                    ),
                )
                prev_status = str(draft[5])
                if prev_status != "under_review":
                    self.conn.execute(
                        "UPDATE listing_drafts SET status = 'under_review', updated_at = ? "
                        "WHERE id = ?",
                        (now, draft_id),
                    )
                    self._record_status_history(
                        draft_id,
                        prev_status,
                        "under_review",
                        user_id,
                        "multi_vehicle_moderation_triggered",
                    )
            if auto_approve:
                open_mod = self.conn.execute(
                    """
                    SELECT COUNT(*) FROM moderation_cases
                    WHERE draft_id = ? AND status IN ('open', 'split_suggested', 'rejected')
                    """,
                    (draft_id,),
                ).fetchone()
                cur_status_row = self.conn.execute(
                    "SELECT status FROM listing_drafts WHERE id = ?",
                    (draft_id,),
                ).fetchone()
                cur_status = str(cur_status_row[0]) if cur_status_row else str(draft[5])
                if (not open_mod or int(open_mod[0]) == 0) and cur_status != "ready":
                    self.conn.execute(
                        """
                        UPDATE listing_drafts
                        SET status = 'ready', updated_at = ?, auto_saved_at = ?
                        WHERE id = ?
                        """,
                        (now, now, draft_id),
                    )
                    self._record_status_history(
                        draft_id,
                        cur_status,
                        "ready",
                        user_id,
                        "media_auto_approved_on_upload",
                    )
            if capture_step_code == "damages":
                self.conn.execute(
                    """
                    UPDATE listing_drafts
                    SET no_damages_declared = 0, updated_at = ?, auto_saved_at = ?
                    WHERE id = ?
                    """,
                    (now, now, draft_id),
                )
            if capture_step_code != "damages":
                self._reconcile_draft_ready_status_tx(draft_id, user_id)
            self.conn.commit()

        run_with_lock_retry(_commit_upload)
        return self._load_media_asset(asset_id)

    def update_asset_plate_mask(
        self,
        user_id: str,
        asset_id: str,
        payload: AssetPlateUpdateRequest,
    ) -> MediaAssetRead:
        asset_row = self.conn.execute(
            """
            SELECT id, draft_id, upload_status, organization_id
            FROM media_assets
            WHERE id = ?
            """,
            (asset_id,),
        ).fetchone()
        if asset_row is None:
            raise ResourceNotFoundError("Media asset not found.")
        draft_id = str(asset_row[1])
        org_id = str(asset_row[3]) if asset_row[3] is not None else None
        self._assert_draft_access(draft_id, user_id)
        if str(asset_row[2]) != "uploaded":
            raise BusinessRuleError("Asset upload must be completed before adjusting plate mask.")

        bbox_tuple: tuple[float, float, float, float] | None = None
        if payload.plate_detected and payload.plate_bbox is not None:
            if len(payload.plate_bbox) != 4:
                raise BusinessRuleError("plateBbox must contain exactly 4 coordinates.")
            coords = [float(v) for v in payload.plate_bbox]
            if any(v < 0.0 or v > 1.0 for v in coords):
                raise BusinessRuleError("plateBbox coordinates must be normalized in [0.0, 1.0].")
            if coords[2] <= coords[0] or coords[3] <= coords[1]:
                raise BusinessRuleError("plateBbox must have positive width and height.")
            bbox_tuple = (coords[0], coords[1], coords[2], coords[3])

        raw_ver_row = self.conn.execute(
            """
            SELECT storage_key
            FROM media_versions
            WHERE media_asset_id = ? AND version_kind = 'original_private'
            ORDER BY created_at ASC, rowid ASC
            LIMIT 1
            """,
            (asset_id,),
        ).fetchone()
        if raw_ver_row is None:
            raise ResourceNotFoundError("Original private media version not found.")
        raw_bytes = self.storage.get_bytes(str(raw_ver_row[0]))
        if raw_bytes is None:
            raise ResourceNotFoundError("Stored original media binary not found.")

        anon_res = create_public_anonymized_original(
            raw_bytes,
            plate_detected=payload.plate_detected,
            plate_bbox=bbox_tuple,
        )
        now = _utc_now()
        bbox_json = (
            json.dumps(list(bbox_tuple)) if (payload.plate_detected and bbox_tuple) else None
        )
        anon_key = f"private/drafts/{draft_id}/{asset_id}/public_anonymized.webp"
        self.storage.put_bytes(
            storage_key=anon_key,
            storage_scope="private",
            mime_type=anon_res.mime_type,
            content=anon_res.output_bytes,
        )

        existing_anon = self.conn.execute(
            """
            SELECT id
            FROM media_versions
            WHERE media_asset_id = ? AND version_kind = 'public_original_anonymized'
            ORDER BY created_at DESC, rowid DESC
            LIMIT 1
            """,
            (asset_id,),
        ).fetchone()

        # Regenera automaticamente versões de showroom_virtual já existentes sem custo
        # extra de créditos e preservando o approval_status anterior de cada uma.
        existing_showrooms = self.conn.execute(
            """
            SELECT id, template_id, storage_key
            FROM media_versions
            WHERE media_asset_id = ? AND version_kind = 'showroom_virtual'
            ORDER BY created_at ASC, rowid ASC
            """,
            (asset_id,),
        ).fetchall()
        regenerated_showrooms: list[tuple[str, Any]] = []
        if existing_showrooms:
            branding_spec: BrandingSpec | None = None
            if org_id:
                b_row = self.conn.execute(
                    """
                    SELECT brand_label, primary_color_hex, accent_color_hex
                    FROM showroom_branding WHERE organization_id = ?
                    """,
                    (org_id,),
                ).fetchone()
                if b_row is not None:
                    branding_spec = BrandingSpec(
                        brand_label=str(b_row[0]),
                        primary_color_hex=str(b_row[1]),
                        accent_color_hex=str(b_row[2]),
                    )
            for sr_row in existing_showrooms:
                ver_id = str(sr_row[0])
                tpl_id = str(sr_row[1]) if sr_row[1] is not None else "tpl-neutral-studio"
                existing_key = str(sr_row[2])
                tpl_row = self.conn.execute(
                    """
                    SELECT slug, name_pt, palette_top_hex, palette_bottom_hex,
                           floor_hex, accent_hex
                    FROM showroom_templates WHERE id = ?
                    """,
                    (tpl_id,),
                ).fetchone()
                if tpl_row is None:
                    tpl_row = self.conn.execute(
                        """
                        SELECT slug, name_pt, palette_top_hex, palette_bottom_hex,
                               floor_hex, accent_hex
                        FROM showroom_templates WHERE id = 'tpl-neutral-studio'
                        """
                    ).fetchone()
                if tpl_row is None:
                    continue
                tpl_spec = ShowroomSpec(
                    slug=str(tpl_row[0]),
                    name_label=str(tpl_row[1]),
                    palette_top_hex=str(tpl_row[2]),
                    palette_bottom_hex=str(tpl_row[3]),
                    floor_hex=str(tpl_row[4]),
                    accent_hex=str(tpl_row[5]),
                )
                sr_res = compose_virtual_showroom(
                    raw_bytes,
                    tpl_spec,
                    plate_detected=payload.plate_detected,
                    plate_bbox=bbox_tuple,
                    branding=branding_spec,
                )
                self.storage.put_bytes(
                    storage_key=existing_key,
                    storage_scope="private",
                    mime_type=sr_res.mime_type,
                    content=sr_res.output_bytes,
                )
                regenerated_showrooms.append((ver_id, sr_res))

        def _commit_plate() -> None:
            self.conn.execute(
                """
                UPDATE media_assets
                SET plate_detected = ?, plate_bbox_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (1 if payload.plate_detected else 0, bbox_json, now, asset_id),
            )
            anon_scope = "public_approved" if payload.auto_approve else "private"
            anon_approval_status = "approved" if payload.auto_approve else "pending_approval"
            anon_ver_id: str
            if existing_anon is not None:
                anon_ver_id = str(existing_anon[0])
                self.conn.execute(
                    """
                    UPDATE media_versions
                    SET storage_key = ?, mime_type = ?, byte_size = ?, width_px = ?,
                        height_px = ?, sha256_hash = ?, plate_anonymized = ?,
                        vehicle_preservation_score = ?, storage_scope = ?,
                        approval_status = ?, approved_by_user_id = ?, approved_at = ?
                    WHERE id = ?
                    """,
                    (
                        anon_key,
                        anon_res.mime_type,
                        anon_res.byte_size,
                        anon_res.width_px,
                        anon_res.height_px,
                        anon_res.sha256_hash,
                        1 if payload.plate_detected else 0,
                        anon_res.vehicle_preservation_score,
                        anon_scope,
                        anon_approval_status,
                        user_id if payload.auto_approve else None,
                        now if payload.auto_approve else None,
                        anon_ver_id,
                    ),
                )
            else:
                anon_ver_id = str(uuid4())
                self.conn.execute(
                    """
                    INSERT INTO media_versions (
                        id, media_asset_id, version_kind, template_id, job_id, storage_scope,
                        storage_key, mime_type, byte_size, width_px, height_px, sha256_hash,
                        is_virtual_environment, plate_anonymized, vehicle_preservation_score,
                        approval_status, approved_by_user_id, approved_at, created_at
                    ) VALUES (?, ?, 'public_original_anonymized', NULL, NULL, ?,
                              ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        anon_ver_id,
                        asset_id,
                        anon_scope,
                        anon_key,
                        anon_res.mime_type,
                        anon_res.byte_size,
                        anon_res.width_px,
                        anon_res.height_px,
                        anon_res.sha256_hash,
                        1 if payload.plate_detected else 0,
                        anon_res.vehicle_preservation_score,
                        anon_approval_status,
                        user_id if payload.auto_approve else None,
                        now if payload.auto_approve else None,
                        now,
                    ),
                )
            if payload.auto_approve:
                self.conn.execute(
                    """
                    INSERT INTO approvals (
                        id, draft_id, media_version_id, actor_user_id, decision, notes, created_at
                    ) VALUES (?, ?, ?, ?, 'approved', ?, ?)
                    """,
                    (
                        str(uuid4()),
                        draft_id,
                        anon_ver_id,
                        user_id,
                        "auto_approved_on_plate_mask_update",
                        now,
                    ),
                )
                open_mod = self.conn.execute(
                    """
                    SELECT COUNT(*) FROM moderation_cases
                    WHERE draft_id = ? AND status IN ('open', 'split_suggested', 'rejected')
                    """,
                    (draft_id,),
                ).fetchone()
                cur_status_row = self.conn.execute(
                    "SELECT status FROM listing_drafts WHERE id = ?",
                    (draft_id,),
                ).fetchone()
                cur_status = str(cur_status_row[0]) if cur_status_row else "in_preparation"
                if (not open_mod or int(open_mod[0]) == 0) and cur_status != "ready":
                    self.conn.execute(
                        """
                        UPDATE listing_drafts
                        SET status = 'ready', updated_at = ?, auto_saved_at = ?
                        WHERE id = ?
                        """,
                        (now, now, draft_id),
                    )
                    self._record_status_history(
                        draft_id,
                        cur_status,
                        "ready",
                        user_id,
                        "media_auto_approved_on_plate_mask_update",
                    )
            for ver_id, sr_res in regenerated_showrooms:
                self.conn.execute(
                    """
                    UPDATE media_versions
                    SET mime_type = ?, byte_size = ?, width_px = ?, height_px = ?,
                        sha256_hash = ?, plate_anonymized = ?, vehicle_preservation_score = ?
                    WHERE id = ?
                    """,
                    (
                        sr_res.mime_type,
                        sr_res.byte_size,
                        sr_res.width_px,
                        sr_res.height_px,
                        sr_res.sha256_hash,
                        1 if payload.plate_detected else 0,
                        sr_res.vehicle_preservation_score,
                        ver_id,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_commit_plate)
        return self._load_media_asset(asset_id)

    def update_asset_damage_details(
        self,
        user_id: str,
        asset_id: str,
        payload: AssetDamageUpdateRequest,
    ) -> MediaAssetRead:
        asset_row = self.conn.execute(
            """
            SELECT id, draft_id, capture_step_code, upload_status,
                   damage_repaired, damage_photo_stage
            FROM media_assets
            WHERE id = ?
            """,
            (asset_id,),
        ).fetchone()
        if asset_row is None:
            raise ResourceNotFoundError("Media asset not found.")
        draft_id = str(asset_row[1])
        self._assert_draft_access(draft_id, user_id)
        if str(asset_row[2]) != "damages":
            raise BusinessRuleError("Somente fotos de avarias podem editar tipo, nota e marcações.")
        if str(asset_row[3]) != "uploaded":
            raise BusinessRuleError("Asset upload must be completed before editing damage details.")
        if payload.damage_type not in ALLOWED_DAMAGE_TYPES:
            raise BusinessRuleError(f"Invalid damage type: {payload.damage_type}.")

        next_repaired = (
            bool(payload.damage_repaired)
            if "damage_repaired" in payload.model_fields_set
            and payload.damage_repaired is not None
            else bool(asset_row[4])
        )
        cur_stage = str(asset_row[5]) if asset_row[5] is not None else None
        if not next_repaired:
            if (
                "damage_photo_stage" in payload.model_fields_set
                and payload.damage_photo_stage in ("before", "after")
            ):
                raise BusinessRuleError(
                    "Avaria não reparada aceita somente foto única (sem antes/depois)."
                )
            next_stage: str | None = "single"
        else:
            req_stage = (
                payload.damage_photo_stage
                if "damage_photo_stage" in payload.model_fields_set
                else cur_stage
            )
            if req_stage not in ("before", "after"):
                req_stage = "before"
            next_stage = req_stage

        cleaned_notes = (payload.damage_notes or "").strip()
        damage_notes = cleaned_notes[:MAX_DAMAGE_NOTES_LEN] if cleaned_notes else None
        markers_list = payload.damage_markers or []
        markers_json = (
            json.dumps([m.model_dump() for m in markers_list[:MAX_DAMAGE_MARKERS_PER_ASSET]])
            if markers_list
            else None
        )
        now = _utc_now()

        def _commit_damage() -> None:
            self.conn.execute(
                """
                UPDATE media_assets
                SET damage_type = ?, damage_notes = ?, damage_markers_json = ?,
                    damage_repaired = ?, damage_photo_stage = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.damage_type,
                    damage_notes,
                    markers_json,
                    1 if next_repaired else 0,
                    next_stage,
                    now,
                    asset_id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_commit_damage)
        return self._load_media_asset(asset_id)

    def _load_media_asset(self, asset_id: str) -> MediaAssetRead:
        row = self.conn.execute(
            """
            SELECT id, draft_id, vehicle_id, capture_step_code, storage_scope,
                   storage_backend, original_filename, mime_type, byte_size,
                   width_px, height_px, exif_stripped, upload_status, moderation_status,
                   detected_vehicle_count, plate_detected, plate_bbox_json, created_at,
                   damage_type, damage_notes, damage_markers_json,
                   damage_repaired, damage_photo_stage, damage_group_id
            FROM media_assets
            WHERE id = ?
            """,
            (asset_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Media asset not found.")
        version_rows = self.conn.execute(
            """
            SELECT id, media_asset_id, version_kind, template_id, job_id, storage_scope,
                   mime_type, byte_size, width_px, height_px, is_virtual_environment,
                   plate_anonymized, vehicle_preservation_score, approval_status, created_at
            FROM media_versions
            WHERE media_asset_id = ?
            ORDER BY created_at ASC, rowid ASC
            """,
            (asset_id,),
        ).fetchall()
        versions = [
            MediaVersionRead(
                id=str(v[0]),
                mediaAssetId=str(v[1]),
                versionKind=str(v[2]),
                templateId=str(v[3]) if v[3] is not None else None,
                jobId=str(v[4]) if v[4] is not None else None,
                storageScope=str(v[5]),
                mimeType=str(v[6]),
                byteSize=int(v[7]),
                widthPx=int(v[8]),
                heightPx=int(v[9]),
                isVirtualEnvironment=bool(v[10]),
                plateAnonymized=bool(v[11]),
                vehiclePreservationScore=int(v[12]),
                approvalStatus=str(v[13]),
                contentUrl=f"/api/v1/media/versions/{v[0]}/content",
                createdAt=str(v[14]),
            )
            for v in version_rows
        ]
        parsed_bbox: list[float] | None = None
        if row[16]:
            try:
                raw_bbox = json.loads(str(row[16]))
                if isinstance(raw_bbox, list) and len(raw_bbox) == 4:
                    parsed_bbox = [float(v) for v in raw_bbox]
            except (ValueError, TypeError):
                parsed_bbox = None
        parsed_markers: list[DamageMarkerPoint] = []
        if len(row) > 20 and row[20]:
            try:
                raw_markers = json.loads(str(row[20]))
                if isinstance(raw_markers, list):
                    for item in raw_markers[:MAX_DAMAGE_MARKERS_PER_ASSET]:
                        if isinstance(item, dict):
                            parsed_markers.append(DamageMarkerPoint.model_validate(item))
            except (ValueError, TypeError):
                parsed_markers = []
        return MediaAssetRead(
            id=str(row[0]),
            draftId=str(row[1]),
            vehicleId=str(row[2]),
            captureStepCode=str(row[3]),
            storageScope=str(row[4]),
            storageBackend=str(row[5]),
            originalFilename=str(row[6]),
            mimeType=str(row[7]),
            byteSize=int(row[8]),
            widthPx=int(row[9]),
            heightPx=int(row[10]),
            exifStripped=bool(row[11]),
            uploadStatus=str(row[12]),
            moderationStatus=str(row[13]),
            detectedVehicleCount=int(row[14]),
            plateDetected=bool(row[15]),
            plateBbox=parsed_bbox,
            damageType=str(row[18]) if len(row) > 18 and row[18] is not None else None,
            damageNotes=str(row[19]) if len(row) > 19 and row[19] is not None else None,
            damageMarkers=parsed_markers,
            damageRepaired=bool(row[21]) if len(row) > 21 and row[21] is not None else False,
            damagePhotoStage=str(row[22]) if len(row) > 22 and row[22] is not None else None,
            damageGroupId=str(row[23]) if len(row) > 23 and row[23] is not None else None,
            versions=versions,
            createdAt=str(row[17]),
        )

    def read_version_content(self, user_id: str, version_id: str) -> tuple[bytes, str]:
        row = self.conn.execute(
            """
            SELECT v.storage_key, v.mime_type, v.version_kind, v.storage_scope, a.draft_id
            FROM media_versions v
            JOIN media_assets a ON a.id = v.media_asset_id
            WHERE v.id = ?
            """,
            (version_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Media version not found.")
        self._assert_draft_access(str(row[4]), user_id)
        data = self.storage.get_bytes(str(row[0]))
        if data is None:
            raise ResourceNotFoundError("Stored media binary not found.")
        return data, str(row[1])

    def quote_job(self, user_id: str, payload: JobQuoteRequest) -> JobQuoteRead:
        self.ensure_catalog_seeded()
        draft = self._assert_draft_access(payload.draft_id, user_id)
        asset_row = self.conn.execute(
            "SELECT id, upload_status FROM media_assets WHERE id = ? AND draft_id = ?",
            (payload.media_asset_id, payload.draft_id),
        ).fetchone()
        if asset_row is None:
            raise ResourceNotFoundError("Media asset not found in draft.")
        if str(asset_row[1]) != "uploaded":
            raise BusinessRuleError("Complete image upload before quoting processing job.")

        if payload.job_type == "showroom_compose":
            tpl_id = payload.template_id or "tpl-neutral-studio"
            tpl_ok = self.conn.execute(
                "SELECT 1 FROM showroom_templates WHERE id = ? AND is_active = 1",
                (tpl_id,),
            ).fetchone()
            if tpl_ok is None:
                raise BusinessRuleError("Showroom template not found.")
        else:
            tpl_id = None

        quoted = JOB_CREDIT_COSTS[payload.job_type]
        org_id = str(draft[3]) if draft[3] is not None else None
        acct = self.get_or_create_credit_account(user_id, org_id)
        return JobQuoteRead(
            jobType=payload.job_type,
            templateId=tpl_id,
            quotedCredits=quoted,
            availableCredits=acct.available_credits,
            reservedCredits=acct.reserved_credits,
            sufficient=acct.available_credits >= quoted,
            isSandbox=True,
            notice=(
                f"Orçamento explícito: {quoted} crédito(s) sandbox reservado(s) na fila e "
                "debitado(s) somente após conclusão bem-sucedida."
            ),
        )

    def _row_to_job(self, row: tuple[Any, ...]) -> ProcessingJobRead:
        return ProcessingJobRead(
            id=str(row[0]),
            draftId=str(row[1]),
            mediaAssetId=str(row[2]),
            jobType=str(row[3]),
            status=str(row[4]),
            idempotencyKey=str(row[5]),
            templateId=str(row[6]) if row[6] is not None else None,
            reservationId=str(row[7]) if row[7] is not None else None,
            quotedCredits=int(row[8]),
            attempts=int(row[9]),
            progressPct=int(row[10]),
            simulateFailure=bool(row[11]),
            errorCode=str(row[12]) if row[12] is not None else None,
            errorMessageSanitized=str(row[13]) if row[13] is not None else None,
            resultVersionId=str(row[14]) if row[14] is not None else None,
            createdAt=str(row[15]),
            completedAt=str(row[16]) if row[16] is not None else None,
        )

    def _load_job(self, job_id: str) -> ProcessingJobRead:
        row = self.conn.execute(
            """
            SELECT id, draft_id, media_asset_id, job_type, status, idempotency_key,
                   template_id, reservation_id, quoted_credits, attempts, progress_pct,
                   simulate_failure, error_code, error_message_sanitized, result_version_id,
                   created_at, completed_at
            FROM processing_jobs
            WHERE id = ?
            """,
            (job_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Processing job not found.")
        return self._row_to_job(tuple(row))

    def create_job(
        self, user_id: str, payload: ProcessingJobCreateRequest, *, app_env: str
    ) -> ProcessingJobRead:
        self.ensure_catalog_seeded()
        draft = self._assert_draft_access(payload.draft_id, user_id)

        existing = self.conn.execute(
            """
            SELECT id, owner_user_id, draft_id FROM processing_jobs WHERE idempotency_key = ?
            """,
            (payload.idempotency_key,),
        ).fetchone()
        if existing is not None:
            if str(existing[1]) != user_id and not self._is_admin(user_id):
                raise PermissionDeniedError("Idempotency key belongs to another owner.")
            if str(existing[2]) != payload.draft_id:
                raise BusinessRuleError("Idempotency key already used for another draft.")
            return self._load_job(str(existing[0]))

        if payload.simulate_failure and app_env == "production":
            raise BusinessRuleError("Simulated worker failures are disabled in production.")

        asset_row = self.conn.execute(
            "SELECT id, upload_status FROM media_assets WHERE id = ? AND draft_id = ?",
            (payload.media_asset_id, payload.draft_id),
        ).fetchone()
        if asset_row is None:
            raise ResourceNotFoundError("Media asset not found in draft.")
        if str(asset_row[1]) != "uploaded":
            raise BusinessRuleError("Upload must be completed before queuing processing.")

        tpl_id = payload.template_id or "tpl-neutral-studio"
        if payload.job_type == "showroom_compose":
            tpl_ok = self.conn.execute(
                "SELECT 1 FROM showroom_templates WHERE id = ? AND is_active = 1",
                (tpl_id,),
            ).fetchone()
            if tpl_ok is None:
                raise BusinessRuleError("Showroom template not found.")
        else:
            tpl_id = None

        quoted = JOB_CREDIT_COSTS[payload.job_type]
        org_id = str(draft[3]) if draft[3] is not None else None
        acct = self.get_or_create_credit_account(user_id, org_id)
        if acct.available_credits < quoted:
            raise BusinessRuleError("Insufficient sandbox credits for processing quote.")

        job_id = str(uuid4())
        res_id = str(uuid4())
        now = _utc_now()

        def _reserve_and_queue() -> None:
            acct_row = self.conn.execute(
                "SELECT available_credits, reserved_credits FROM credit_accounts WHERE id = ?",
                (acct.id,),
            ).fetchone()
            avail = int(acct_row[0])
            resvd = int(acct_row[1])
            if avail < quoted:
                raise BusinessRuleError("Insufficient sandbox credits.")

            new_avail = avail - quoted
            new_resvd = resvd + quoted
            self.conn.execute(
                """
                UPDATE credit_accounts
                SET available_credits = ?, reserved_credits = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_avail, new_resvd, now, acct.id),
            )
            self.conn.execute(
                """
                INSERT INTO credit_reservations (
                    id, account_id, idempotency_key, amount_credits, status,
                    reason, reference_type, reference_id, created_at, resolved_at
                ) VALUES (?, ?, ?, ?, 'reserved', ?, 'processing_job', ?, ?, NULL)
                """,
                (
                    res_id,
                    acct.id,
                    f"res:{payload.idempotency_key}",
                    quoted,
                    payload.job_type,
                    job_id,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO credit_ledger (
                    id, account_id, reservation_id, entry_type,
                    delta_available, delta_reserved,
                    balance_available_after, balance_reserved_after,
                    idempotency_key, description, created_at
                ) VALUES (?, ?, ?, 'reserve', ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    acct.id,
                    res_id,
                    -quoted,
                    quoted,
                    new_avail,
                    new_resvd,
                    f"ledger:reserve:{payload.idempotency_key}",
                    f"Reserva atômica ({payload.job_type}) job {job_id[:8]}",
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO processing_jobs (
                    id, draft_id, media_asset_id, owner_user_id, organization_id,
                    job_type, status, idempotency_key, template_id, reservation_id,
                    quoted_credits, attempts, max_attempts, lease_owner, lease_expires_at,
                    heartbeat_at, progress_pct, simulate_failure, error_code,
                    error_message_sanitized, result_version_id, created_at, updated_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, 0, 3, NULL, NULL,
                          NULL, 0, ?, NULL, NULL, NULL, ?, ?, NULL)
                """,
                (
                    job_id,
                    payload.draft_id,
                    payload.media_asset_id,
                    user_id,
                    org_id,
                    payload.job_type,
                    payload.idempotency_key,
                    tpl_id,
                    res_id,
                    quoted,
                    1 if payload.simulate_failure else 0,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_reserve_and_queue)
        return self._load_job(job_id)

    def run_job(self, user_id: str, job_id: str) -> ProcessingJobRead:
        row = self.conn.execute(
            """
            SELECT id, draft_id, media_asset_id, job_type, status, template_id,
                   reservation_id, quoted_credits, attempts, simulate_failure, organization_id
            FROM processing_jobs
            WHERE id = ?
            """,
            (job_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Processing job not found.")

        draft_id = str(row[1])
        draft = self._assert_draft_access(draft_id, user_id)
        status_now = str(row[4])
        if status_now in ("succeeded", "failed", "cancelled"):
            return self._load_job(job_id)

        asset_id = str(row[2])
        job_type = str(row[3])
        tpl_id = str(row[5]) if row[5] is not None else "tpl-neutral-studio"
        res_id = str(row[6]) if row[6] is not None else None
        quoted = int(row[7])
        attempts = int(row[8]) + 1
        simulate_failure = bool(row[9])
        org_id = str(row[10]) if row[10] is not None else None

        now_start = _utc_now()
        lease_exp = (datetime.now(UTC) + timedelta(seconds=60)).isoformat().replace("+00:00", "Z")

        def _claim() -> None:
            self.conn.execute(
                """
                UPDATE processing_jobs
                SET status = 'running', attempts = ?, lease_owner = 'autostudio-worker-local',
                    lease_expires_at = ?, heartbeat_at = ?, progress_pct = 35, updated_at = ?
                WHERE id = ?
                """,
                (attempts, lease_exp, now_start, now_start, job_id),
            )
            self.conn.commit()

        run_with_lock_retry(_claim)

        if simulate_failure:
            self._fail_and_refund_job(job_id, res_id, quoted)
            return self._load_job(job_id)

        asset_row = self.conn.execute(
            """
            SELECT storage_key, plate_detected, plate_bbox_json
            FROM media_assets
            WHERE id = ?
            """,
            (asset_id,),
        ).fetchone()
        raw_bytes = self.storage.get_bytes(str(asset_row[0])) if asset_row else None
        if asset_row is None or raw_bytes is None:
            self._fail_and_refund_job(
                job_id,
                res_id,
                quoted,
                error_code="source_binary_missing",
                error_message="Original private image could not be loaded; credits refunded.",
            )
            return self._load_job(job_id)

        plate_detected = bool(asset_row[1])
        plate_bbox: tuple[float, float, float, float] | None = None
        if asset_row[2]:
            coords = json.loads(str(asset_row[2]))
            if len(coords) == 4:
                plate_bbox = (
                    float(coords[0]),
                    float(coords[1]),
                    float(coords[2]),
                    float(coords[3]),
                )

        if job_type == "anonymize_original":
            processed = create_public_anonymized_original(
                raw_bytes, plate_detected=plate_detected, plate_bbox=plate_bbox
            )
            version_kind = "public_original_anonymized"
            out_key = f"private/drafts/{draft_id}/{asset_id}/anonymized_{job_id}.webp"
            tpl_ref = None
        else:
            tpl_row = self.conn.execute(
                """
                SELECT slug, name_pt, palette_top_hex, palette_bottom_hex, floor_hex, accent_hex
                FROM showroom_templates WHERE id = ?
                """,
                (tpl_id,),
            ).fetchone()
            tpl_spec = ShowroomSpec(
                slug=str(tpl_row[0]),
                name_label=str(tpl_row[1]),
                palette_top_hex=str(tpl_row[2]),
                palette_bottom_hex=str(tpl_row[3]),
                floor_hex=str(tpl_row[4]),
                accent_hex=str(tpl_row[5]),
            )
            branding_spec: BrandingSpec | None = None
            if org_id:
                b_row = self.conn.execute(
                    """
                    SELECT brand_label, primary_color_hex, accent_color_hex
                    FROM showroom_branding WHERE organization_id = ?
                    """,
                    (org_id,),
                ).fetchone()
                if b_row is not None:
                    branding_spec = BrandingSpec(
                        brand_label=str(b_row[0]),
                        primary_color_hex=str(b_row[1]),
                        accent_color_hex=str(b_row[2]),
                    )
            processed = compose_virtual_showroom(
                raw_bytes,
                tpl_spec,
                plate_detected=plate_detected,
                plate_bbox=plate_bbox,
                branding=branding_spec,
            )
            version_kind = "showroom_virtual"
            out_key = f"private/drafts/{draft_id}/{asset_id}/showroom_{job_id}.webp"
            tpl_ref = tpl_id

        self.storage.put_bytes(
            storage_key=out_key,
            storage_scope="private",
            mime_type=processed.mime_type,
            content=processed.output_bytes,
        )

        version_id = str(uuid4())
        now_done = _utc_now()

        def _settle_and_complete() -> None:
            self.conn.execute(
                """
                INSERT INTO media_versions (
                    id, media_asset_id, version_kind, template_id, job_id, storage_scope,
                    storage_key, mime_type, byte_size, width_px, height_px, sha256_hash,
                    is_virtual_environment, plate_anonymized, vehicle_preservation_score,
                    approval_status, approved_by_user_id, approved_at, created_at
                ) VALUES (?, ?, ?, ?, ?, 'private', ?, ?, ?, ?, ?, ?, ?, ?, ?,
                          'pending_approval', NULL, NULL, ?)
                """,
                (
                    version_id,
                    asset_id,
                    version_kind,
                    tpl_ref,
                    job_id,
                    out_key,
                    processed.mime_type,
                    processed.byte_size,
                    processed.width_px,
                    processed.height_px,
                    processed.sha256_hash,
                    1 if processed.is_virtual_environment else 0,
                    1 if processed.plate_anonymized else 0,
                    processed.vehicle_preservation_score,
                    now_done,
                ),
            )
            if res_id:
                res_row = self.conn.execute(
                    "SELECT account_id, status FROM credit_reservations WHERE id = ?",
                    (res_id,),
                ).fetchone()
                if res_row is not None and str(res_row[1]) == "reserved":
                    acct_id = str(res_row[0])
                    acct_row = self.conn.execute(
                        "SELECT available_credits, reserved_credits FROM credit_accounts "
                        "WHERE id = ?",
                        (acct_id,),
                    ).fetchone()
                    avail = int(acct_row[0])
                    new_resvd = max(0, int(acct_row[1]) - quoted)
                    self.conn.execute(
                        """
                        UPDATE credit_accounts
                        SET reserved_credits = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (new_resvd, now_done, acct_id),
                    )
                    self.conn.execute(
                        """
                        UPDATE credit_reservations
                        SET status = 'settled', resolved_at = ?
                        WHERE id = ?
                        """,
                        (now_done, res_id),
                    )
                    self.conn.execute(
                        """
                        INSERT INTO credit_ledger (
                            id, account_id, reservation_id, entry_type,
                            delta_available, delta_reserved,
                            balance_available_after, balance_reserved_after,
                            idempotency_key, description, created_at
                        ) VALUES (?, ?, ?, 'debit_confirm', 0, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            str(uuid4()),
                            acct_id,
                            res_id,
                            -quoted,
                            avail,
                            new_resvd,
                            f"ledger:debit:{job_id}",
                            f"Débito confirmado ({job_type}) job {job_id[:8]}",
                            now_done,
                        ),
                    )
            self.conn.execute(
                """
                UPDATE processing_jobs
                SET status = 'succeeded', progress_pct = 100, result_version_id = ?,
                    updated_at = ?, completed_at = ?
                WHERE id = ?
                """,
                (version_id, now_done, now_done, job_id),
            )
            prev_status = str(draft[5])
            if prev_status == "draft":
                self.conn.execute(
                    "UPDATE listing_drafts SET status = 'in_preparation', updated_at = ? "
                    "WHERE id = ?",
                    (now_done, draft_id),
                )
                self._record_status_history(
                    draft_id,
                    prev_status,
                    "in_preparation",
                    user_id,
                    "showroom_processing_succeeded",
                )
            self.conn.commit()

        run_with_lock_retry(_settle_and_complete)
        return self._load_job(job_id)

    def _fail_and_refund_job(
        self,
        job_id: str,
        res_id: str | None,
        quoted: int,
        *,
        error_code: str = "simulated_worker_failure",
        error_message: str = "Simulated technical failure; reserved sandbox credits refunded.",
    ) -> None:
        now = _utc_now()

        def _refund() -> None:
            if res_id:
                res_row = self.conn.execute(
                    "SELECT account_id, status FROM credit_reservations WHERE id = ?",
                    (res_id,),
                ).fetchone()
                if res_row is not None and str(res_row[1]) == "reserved":
                    acct_id = str(res_row[0])
                    acct_row = self.conn.execute(
                        "SELECT available_credits, reserved_credits FROM credit_accounts "
                        "WHERE id = ?",
                        (acct_id,),
                    ).fetchone()
                    new_avail = int(acct_row[0]) + quoted
                    new_resvd = max(0, int(acct_row[1]) - quoted)
                    self.conn.execute(
                        """
                        UPDATE credit_accounts
                        SET available_credits = ?, reserved_credits = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (new_avail, new_resvd, now, acct_id),
                    )
                    self.conn.execute(
                        """
                        UPDATE credit_reservations
                        SET status = 'released', resolved_at = ?
                        WHERE id = ?
                        """,
                        (now, res_id),
                    )
                    self.conn.execute(
                        """
                        INSERT INTO credit_ledger (
                            id, account_id, reservation_id, entry_type,
                            delta_available, delta_reserved,
                            balance_available_after, balance_reserved_after,
                            idempotency_key, description, created_at
                        ) VALUES (?, ?, ?, 'refund_release', ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            str(uuid4()),
                            acct_id,
                            res_id,
                            quoted,
                            -quoted,
                            new_avail,
                            new_resvd,
                            f"ledger:refund:{job_id}",
                            f"Restituição integral por falha técnica job {job_id[:8]}",
                            now,
                        ),
                    )
            self.conn.execute(
                """
                UPDATE processing_jobs
                SET status = 'failed', progress_pct = 0, error_code = ?,
                    error_message_sanitized = ?, updated_at = ?, completed_at = ?
                WHERE id = ?
                """,
                (error_code, error_message, now, now, job_id),
            )
            self.conn.commit()

        run_with_lock_retry(_refund)

    def approve_media_versions(
        self, user_id: str, payload: MediaApprovalRequest
    ) -> list[ApprovalRecordRead]:
        draft = self._assert_draft_access(payload.draft_id, user_id)
        placeholders = ", ".join("?" for _ in payload.media_version_ids)
        rows = self.conn.execute(
            f"""
            SELECT v.id, v.version_kind
            FROM media_versions v
            JOIN media_assets a ON a.id = v.media_asset_id
            WHERE a.draft_id = ? AND v.id IN ({placeholders})
            """,
            (payload.draft_id, *payload.media_version_ids),
        ).fetchall()
        found_map = {str(r[0]): str(r[1]) for r in rows}
        if len(found_map) != len(set(payload.media_version_ids)):
            raise ResourceNotFoundError("One or more media versions do not belong to this draft.")

        for vid, kind in found_map.items():
            if kind == "original_private":
                raise BusinessRuleError(
                    f"Version {vid} is original_private and cannot be approved for public exposure."
                )

        now = _utc_now()
        next_scope = "public_approved" if payload.decision == "approved" else "private"
        created_records: list[ApprovalRecordRead] = []

        def _apply_approvals() -> None:
            for vid in dict.fromkeys(payload.media_version_ids):
                app_id = str(uuid4())
                self.conn.execute(
                    """
                    UPDATE media_versions
                    SET approval_status = ?, storage_scope = ?,
                        approved_by_user_id = ?, approved_at = ?
                    WHERE id = ?
                    """,
                    (
                        payload.decision,
                        next_scope,
                        user_id if payload.decision == "approved" else None,
                        now if payload.decision == "approved" else None,
                        vid,
                    ),
                )
                self.conn.execute(
                    """
                    INSERT INTO approvals (
                        id, draft_id, media_version_id, actor_user_id, decision, notes, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (app_id, payload.draft_id, vid, user_id, payload.decision, payload.notes, now),
                )
                created_records.append(
                    ApprovalRecordRead(
                        id=app_id,
                        draftId=payload.draft_id,
                        mediaVersionId=vid,
                        decision=payload.decision,
                        notes=payload.notes,
                        createdAt=now,
                    )
                )

            if payload.decision == "approved":
                open_mod = self.conn.execute(
                    """
                    SELECT COUNT(*) FROM moderation_cases
                    WHERE draft_id = ? AND status IN ('open', 'split_suggested', 'rejected')
                    """,
                    (payload.draft_id,),
                ).fetchone()
                prev_status = str(draft[5])
                if open_mod and int(open_mod[0]) == 0 and prev_status != "ready":
                    self.conn.execute(
                        "UPDATE listing_drafts SET status = 'ready', updated_at = ? WHERE id = ?",
                        (now, payload.draft_id),
                    )
                    self._record_status_history(
                        payload.draft_id,
                        prev_status,
                        "ready",
                        user_id,
                        "media_versions_approved",
                    )
            else:
                self._reconcile_draft_ready_status_tx(payload.draft_id, user_id)
            self.conn.commit()

        run_with_lock_retry(_apply_approvals)
        return created_records

    def list_moderation_cases(
        self, user_id: str, draft_id: str | None = None
    ) -> list[ModerationCaseRead]:
        is_admin = self._is_admin(user_id)
        if draft_id is not None:
            self._assert_draft_access(draft_id, user_id)
            rows = self.conn.execute(
                """
                SELECT id, draft_id, media_asset_id, case_type, severity, status,
                       summary, suggested_action, review_notes, created_at, updated_at
                FROM moderation_cases
                WHERE draft_id = ?
                ORDER BY created_at DESC
                """,
                (draft_id,),
            ).fetchall()
        elif is_admin:
            rows = self.conn.execute(
                """
                SELECT id, draft_id, media_asset_id, case_type, severity, status,
                       summary, suggested_action, review_notes, created_at, updated_at
                FROM moderation_cases
                ORDER BY created_at DESC
                """
            ).fetchall()
        else:
            rows = self.conn.execute(
                """
                SELECT c.id, c.draft_id, c.media_asset_id, c.case_type, c.severity, c.status,
                       c.summary, c.suggested_action, c.review_notes, c.created_at, c.updated_at
                FROM moderation_cases c
                JOIN listing_drafts d ON d.id = c.draft_id
                LEFT JOIN memberships m
                  ON m.organization_id = d.organization_id
                 AND m.user_id = ? AND m.status = 'active'
                WHERE d.owner_user_id = ? OR m.user_id IS NOT NULL
                ORDER BY c.created_at DESC
                """,
                (user_id, user_id),
            ).fetchall()

        return [
            ModerationCaseRead(
                id=str(r[0]),
                draftId=str(r[1]),
                mediaAssetId=str(r[2]) if r[2] is not None else None,
                caseType=str(r[3]),
                severity=str(r[4]),
                status=str(r[5]),
                summary=str(r[6]),
                suggestedAction=str(r[7]),
                reviewNotes=str(r[8]) if r[8] is not None else None,
                createdAt=str(r[9]),
                updatedAt=str(r[10]),
            )
            for r in rows
        ]

    def review_moderation_case(
        self, user_id: str, case_id: str, payload: ModerationReviewRequest
    ) -> ModerationCaseRead:
        IdentityRepository(self.conn)._require_admin(user_id)
        row = self.conn.execute(
            """
            SELECT id, draft_id, media_asset_id, case_type, severity, status,
                   summary, suggested_action, created_at
            FROM moderation_cases
            WHERE id = ?
            """,
            (case_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Moderation case not found.")

        draft_id = str(row[1])
        asset_id = str(row[2]) if row[2] is not None else None
        now = _utc_now()

        def _review() -> None:
            self.conn.execute(
                """
                UPDATE moderation_cases
                SET status = ?, reviewed_by_user_id = ?, review_notes = ?, updated_at = ?
                WHERE id = ?
                """,
                (payload.decision, user_id, payload.review_notes.strip(), now, case_id),
            )
            if asset_id:
                asset_mod = "rejected" if payload.decision == "rejected" else "approved"
                self.conn.execute(
                    "UPDATE media_assets SET moderation_status = ?, updated_at = ? WHERE id = ?",
                    (asset_mod, now, asset_id),
                )
            draft_row = self.conn.execute(
                "SELECT status FROM listing_drafts WHERE id = ?", (draft_id,)
            ).fetchone()
            prev_status = str(draft_row[0]) if draft_row else "under_review"
            next_status = "blocked" if payload.decision == "rejected" else "in_preparation"
            self.conn.execute(
                "UPDATE listing_drafts SET status = ?, updated_at = ? WHERE id = ?",
                (next_status, now, draft_id),
            )
            self._record_status_history(
                draft_id,
                prev_status,
                next_status,
                user_id,
                f"moderation_case_{payload.decision}",
            )
            self.conn.commit()

        run_with_lock_retry(_review)
        return ModerationCaseRead(
            id=str(row[0]),
            draftId=draft_id,
            mediaAssetId=asset_id,
            caseType=str(row[3]),
            severity=str(row[4]),
            status=payload.decision,
            summary=str(row[6]),
            suggestedAction=str(row[7]),
            reviewNotes=payload.review_notes.strip(),
            createdAt=str(row[8]),
            updatedAt=now,
        )

    def generate_presale_report(self, user_id: str, draft_id: str) -> PresaleReportRead:
        draft = self._assert_draft_access(draft_id, user_id)
        veh_row = self.conn.execute(
            """
            SELECT configuration_id, current_odometer_km, sale_country_code, exterior_color
            FROM vehicles WHERE id = ?
            """,
            (str(draft[1]),),
        ).fetchone()
        uploaded_steps = {
            str(r[0])
            for r in self.conn.execute(
                """
                SELECT DISTINCT capture_step_code FROM media_assets
                WHERE draft_id = ? AND upload_status = 'uploaded'
                """,
                (draft_id,),
            ).fetchall()
        }
        required_total = sum(1 for s in PHOTO_CAPTURE_STEPS if s["is_required"])
        required_covered = sum(
            1 for s in PHOTO_CAPTURE_STEPS if s["is_required"] and s["code"] in uploaded_steps
        )
        photo_pct = int(round((required_covered / max(1, required_total)) * 100))

        completeness = int(round(photo_pct * 0.5))
        if veh_row and veh_row[0]:
            completeness += 20
        if veh_row and veh_row[1] is not None:
            completeness += 15
        if draft[6] is not None:
            completeness += 15

        ver_row = self.conn.execute(
            "SELECT COALESCE(MAX(version_number), 0) FROM presale_reports WHERE draft_id = ?",
            (draft_id,),
        ).fetchone()
        version_number = int(ver_row[0]) + 1 if ver_row else 1

        report_id = str(uuid4())
        now = _utc_now()
        region_label = f"{veh_row[2]}-synthetic-pilot" if veh_row else "BR-synthetic-pilot"
        disclaimer = (
            "Relatório informativo de pré-venda AutoStudio. Não constitui diagnóstico mecânico "
            "por imagem; melhorias estéticas sugeridas são opcionais e não condicionam publicação."
        )

        missing_required = [
            str(s["title_pt"])
            for s in PHOTO_CAPTURE_STEPS
            if s["is_required"] and s["code"] not in uploaded_steps
        ]
        recs: list[tuple[str, str, str, str, str, str]] = []
        if missing_required:
            sample_missing = ", ".join(missing_required[:4])
            recs.append(
                (
                    "photos_coverage",
                    "high",
                    "Completar ângulos guiados obrigatórios",
                    f"Faltam {len(missing_required)} passos fotográficos ({sample_missing}).",
                    f"required_steps:{required_covered}/{required_total}",
                    "autostudio_capture",
                )
            )
        if not veh_row or veh_row[1] is None:
            recs.append(
                (
                    "odometer_documentation",
                    "medium",
                    "Informar quilometragem e foto do odômetro",
                    "Aumenta transparência técnica e pontuação de qualidade sem inventar dados.",
                    "vehicle.current_odometer_km=null",
                    "passport_update",
                )
            )
        recs.append(
            (
                "interior_detailing",
                "low",
                "Higienização interna opcional (estética)",
                "Sugestão opcional pré-sessão; pode dispensar sem bloquear o anúncio.",
                "presale_checklist:interior_appearance",
                "workshop_detailing",
            )
        )
        recs.append(
            (
                "tires_inspection",
                "medium",
                "Verificação visual e registro de pneus",
                "Fotografar sulcos e verificar desgaste presencialmente antes de ofertas.",
                "capture_step:wheels_tires",
                "workshop_tires",
            )
        )

        rec_models: list[PresaleRecommendationRead] = []

        def _persist() -> None:
            self.conn.execute(
                """
                INSERT INTO presale_reports (
                    id, draft_id, version_number, completeness_score, photo_coverage_pct,
                    price_guidance_status, price_min_minor, price_max_minor, price_avg_minor,
                    price_median_minor, price_sample_size, price_currency_code,
                    price_region_label, price_observed_at, disclaimer_text, created_at
                ) VALUES (?, ?, ?, ?, ?, 'insufficient_sample', NULL, NULL, NULL, NULL,
                          0, ?, ?, ?, ?, ?)
                """,
                (
                    report_id,
                    draft_id,
                    version_number,
                    min(100, completeness),
                    photo_pct,
                    str(draft[7]),
                    region_label,
                    now,
                    disclaimer,
                    now,
                ),
            )
            for cat, prio, title, desc, ev_ref, svc_type in recs:
                rec_id = str(uuid4())
                self.conn.execute(
                    """
                    INSERT INTO presale_recommendations (
                        id, report_id, category, priority, title, description,
                        evidence_ref, service_link_type, is_optional, status, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)
                    """,
                    (rec_id, report_id, cat, prio, title, desc, ev_ref, svc_type, now),
                )
                rec_models.append(
                    PresaleRecommendationRead(
                        id=rec_id,
                        reportId=report_id,
                        category=cat,
                        priority=prio,
                        title=title,
                        description=desc,
                        evidenceRef=ev_ref,
                        serviceLinkType=svc_type,
                        isOptional=True,
                        status="pending",
                        updatedAt=now,
                    )
                )
            prev_status = str(draft[5])
            if prev_status in ("draft", "in_preparation"):
                self.conn.execute(
                    "UPDATE listing_drafts SET status = 'report_available', updated_at = ? "
                    "WHERE id = ?",
                    (now, draft_id),
                )
                self._record_status_history(
                    draft_id,
                    prev_status,
                    "report_available",
                    user_id,
                    "presale_report_generated",
                )
            self.conn.commit()

        run_with_lock_retry(_persist)
        return PresaleReportRead(
            id=report_id,
            draftId=draft_id,
            versionNumber=version_number,
            completenessScore=min(100, completeness),
            photoCoveragePct=photo_pct,
            priceGuidanceStatus="insufficient_sample",
            priceMinMinor=None,
            priceMaxMinor=None,
            priceAvgMinor=None,
            priceMedianMinor=None,
            priceSampleSize=0,
            priceCurrencyCode=str(draft[7]),
            priceRegionLabel=region_label,
            priceObservedAt=now,
            disclaimerText=disclaimer,
            recommendations=rec_models,
            createdAt=now,
        )

    def update_presale_recommendation(
        self, user_id: str, rec_id: str, payload: PresaleRecommendationUpdateRequest
    ) -> PresaleRecommendationRead:
        row = self.conn.execute(
            """
            SELECT rc.id, rc.report_id, rp.draft_id, rc.category, rc.priority,
                   rc.title, rc.description, rc.evidence_ref, rc.service_link_type, rc.is_optional
            FROM presale_recommendations rc
            JOIN presale_reports rp ON rp.id = rc.report_id
            WHERE rc.id = ?
            """,
            (rec_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Pre-sale recommendation not found.")

        self._assert_draft_access(str(row[2]), user_id)
        now = _utc_now()

        def _update() -> None:
            self.conn.execute(
                "UPDATE presale_recommendations SET status = ?, updated_at = ? WHERE id = ?",
                (payload.status, now, rec_id),
            )
            self.conn.commit()

        run_with_lock_retry(_update)
        return PresaleRecommendationRead(
            id=str(row[0]),
            reportId=str(row[1]),
            category=str(row[3]),
            priority=str(row[4]),
            title=str(row[5]),
            description=str(row[6]),
            evidenceRef=str(row[7]),
            serviceLinkType=str(row[8]),
            isOptional=bool(row[9]),
            status=payload.status,
            updatedAt=now,
        )

    def get_draft_detail(self, user_id: str, draft_id: str) -> DraftDetailRead:
        # Fase 0: leitura pura — nunca disparar escrita/purge colateral durante GET
        draft_row = self._assert_draft_access(draft_id, user_id)
        asset_ids = [
            str(r[0])
            for r in self.conn.execute(
                """
                SELECT ma.id
                FROM media_assets ma
                LEFT JOIN photo_capture_steps pcs ON pcs.code = ma.capture_step_code
                WHERE ma.draft_id = ? AND ma.upload_status = 'uploaded'
                ORDER BY CASE WHEN ma.capture_step_code = 'damages' THEN 1 ELSE 0 END ASC,
                         COALESCE(pcs.sort_order, 999) ASC,
                         ma.created_at ASC
                """,
                (draft_id,),
            ).fetchall()
        ]
        assets = [self._load_media_asset(aid) for aid in asset_ids]
        job_rows = self.conn.execute(
            """
            SELECT id, draft_id, media_asset_id, job_type, status, idempotency_key,
                   template_id, reservation_id, quoted_credits, attempts, progress_pct,
                   simulate_failure, error_code, error_message_sanitized, result_version_id,
                   created_at, completed_at
            FROM processing_jobs
            WHERE draft_id = ?
            ORDER BY created_at DESC, rowid DESC
            """,
            (draft_id,),
        ).fetchall()
        jobs = [self._row_to_job(tuple(r)) for r in job_rows]
        mod_cases = self.list_moderation_cases(user_id, draft_id=draft_id)
        app_rows = self.conn.execute(
            """
            SELECT id, draft_id, media_version_id, decision, notes, created_at
            FROM approvals
            WHERE draft_id = ?
            ORDER BY created_at DESC
            """,
            (draft_id,),
        ).fetchall()
        approvals = [
            ApprovalRecordRead(
                id=str(r[0]),
                draftId=str(r[1]),
                mediaVersionId=str(r[2]),
                decision=str(r[3]),
                notes=str(r[4]) if r[4] is not None else None,
                createdAt=str(r[5]),
            )
            for r in app_rows
        ]
        hist_rows = self.conn.execute(
            """
            SELECT id, from_status, to_status, reason, created_at
            FROM listing_draft_status_history
            WHERE draft_id = ?
            ORDER BY created_at DESC, rowid DESC
            """,
            (draft_id,),
        ).fetchall()
        history = [
            DraftStatusHistoryRead(
                id=str(r[0]),
                fromStatus=str(r[1]) if r[1] is not None else None,
                toStatus=str(r[2]),
                reason=str(r[3]),
                createdAt=str(r[4]),
            )
            for r in hist_rows
        ]

        rp_row = self.conn.execute(
            """
            SELECT id, draft_id, version_number, completeness_score, photo_coverage_pct,
                   price_guidance_status, price_min_minor, price_max_minor, price_avg_minor,
                   price_median_minor, price_sample_size, price_currency_code,
                   price_region_label, price_observed_at, disclaimer_text, created_at
            FROM presale_reports
            WHERE draft_id = ?
            ORDER BY version_number DESC
            LIMIT 1
            """,
            (draft_id,),
        ).fetchone()
        latest_report: PresaleReportRead | None = None
        if rp_row is not None:
            rec_rows = self.conn.execute(
                """
                SELECT id, report_id, category, priority, title, description,
                       evidence_ref, service_link_type, is_optional, status, updated_at
                FROM presale_recommendations
                WHERE report_id = ?
                ORDER BY rowid ASC
                """,
                (str(rp_row[0]),),
            ).fetchall()
            latest_report = PresaleReportRead(
                id=str(rp_row[0]),
                draftId=str(rp_row[1]),
                versionNumber=int(rp_row[2]),
                completenessScore=int(rp_row[3]),
                photoCoveragePct=int(rp_row[4]),
                priceGuidanceStatus=str(rp_row[5]),
                priceMinMinor=int(rp_row[6]) if rp_row[6] is not None else None,
                priceMaxMinor=int(rp_row[7]) if rp_row[7] is not None else None,
                priceAvgMinor=int(rp_row[8]) if rp_row[8] is not None else None,
                priceMedianMinor=int(rp_row[9]) if rp_row[9] is not None else None,
                priceSampleSize=int(rp_row[10]),
                priceCurrencyCode=str(rp_row[11]),
                priceRegionLabel=str(rp_row[12]),
                priceObservedAt=str(rp_row[13]),
                disclaimerText=str(rp_row[14]),
                recommendations=[
                    PresaleRecommendationRead(
                        id=str(rc[0]),
                        reportId=str(rc[1]),
                        category=str(rc[2]),
                        priority=str(rc[3]),
                        title=str(rc[4]),
                        description=str(rc[5]),
                        evidenceRef=str(rc[6]),
                        serviceLinkType=str(rc[7]),
                        isOptional=bool(rc[8]),
                        status=str(rc[9]),
                        updatedAt=str(rc[10]),
                    )
                    for rc in rec_rows
                ],
                createdAt=str(rp_row[15]),
            )

        documents = self._list_draft_documents(draft_id)
        return DraftDetailRead(
            draft=self._row_to_draft_summary(draft_row),
            assets=assets,
            documents=documents,
            jobs=jobs,
            moderationCases=mod_cases,
            approvals=approvals,
            latestPresaleReport=latest_report,
            statusHistory=history,
        )

    def _list_draft_documents(self, draft_id: str) -> list[DraftDocumentRead]:
        rows = self.conn.execute(
            """
            SELECT id, draft_id, vehicle_id, listing_id, document_category,
                   original_filename, mime_type, byte_size, sha256_hash,
                   storage_backend, notes, created_at
            FROM vehicle_documents
            WHERE draft_id = ? AND status = 'active'
            ORDER BY created_at ASC
            """,
            (draft_id,),
        ).fetchall()
        return [
            DraftDocumentRead(
                id=str(r[0]),
                draftId=str(r[1]) if r[1] is not None else None,
                vehicleId=str(r[2]),
                listingId=str(r[3]) if r[3] is not None else None,
                documentCategory=str(r[4]),
                originalFilename=str(r[5]),
                mimeType=str(r[6]),
                byteSize=int(r[7]),
                sha256Hash=str(r[8]),
                storageBackend=str(r[9]),
                notes=str(r[10]) if r[10] is not None else None,
                contentUrl=f"/api/v1/autostudio/documents/{r[0]}/content",
                createdAt=str(r[11]),
            )
            for r in rows
        ]

    def upload_draft_document(
        self,
        *,
        user_id: str,
        draft_id: str,
        filename: str,
        mime_type: str,
        raw_bytes: bytes,
        document_category: str = "maintenance_receipt",
        notes: str | None = None,
    ) -> DraftDocumentRead:
        allowed_categories = {
            "maintenance_receipt",
            "owner_manual",
            "inspection_report",
            "service_invoice",
            "other",
        }
        max_documents_per_draft = 10
        max_document_bytes = 10 * 1024 * 1024

        draft = self._assert_draft_access(draft_id, user_id)
        if str(draft[5]) == "published":
            raise BusinessRuleError("Rascunho já publicado não aceita novos anexos.")

        category = (document_category or "maintenance_receipt").strip()
        if category not in allowed_categories:
            raise BusinessRuleError(f"Categoria de documento inválida: {category}.")

        count_row = self.conn.execute(
            """
            SELECT COUNT(*) FROM vehicle_documents
            WHERE draft_id = ? AND status = 'active'
            """,
            (draft_id,),
        ).fetchone()
        if count_row and int(count_row[0]) >= max_documents_per_draft:
            raise BusinessRuleError(
                f"Limite de {max_documents_per_draft} documentos atingido para este rascunho."
            )

        if not raw_bytes or len(raw_bytes) > max_document_bytes:
            raise BusinessRuleError("O arquivo deve ter entre 1 byte e 10 MB.")

        safe_name = os.path.basename((filename or "documento").strip())[:180] or "documento"
        normalized_mime = (mime_type or "").split(";")[0].strip().lower()
        if not normalized_mime and safe_name.lower().endswith(".pdf"):
            normalized_mime = "application/pdf"

        if normalized_mime == "application/pdf" or safe_name.lower().endswith(".pdf"):
            if not raw_bytes.startswith(b"%PDF-"):
                raise BusinessRuleError("Arquivo PDF inválido.")
            final_bytes = raw_bytes
            final_mime = "application/pdf"
            ext = "pdf"
            sha256_hex = hashlib.sha256(final_bytes).hexdigest()
        elif normalized_mime in ("image/jpeg", "image/jpg", "image/png", "image/webp"):
            try:
                validated = validate_and_strip_exif(raw_bytes)
            except MediaValidationError as exc:
                raise BusinessRuleError(str(exc)) from exc
            final_bytes = validated.sanitized_bytes
            final_mime = validated.mime_type
            ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}[validated.output_format]
            sha256_hex = validated.sha256_hash
        else:
            raise BusinessRuleError(
                "Formato não suportado. Envie foto (JPEG, PNG, WebP) ou PDF."
            )

        doc_id = str(uuid4())
        vehicle_id = str(draft[1])
        org_id = str(draft[3]) if draft[3] is not None else None
        storage_key = f"private/documents/{vehicle_id}/{doc_id}.{ext}"
        cleaned_notes = (notes or "").strip()[:300] or None
        now = _utc_now()

        # Persiste o binário diretamente no banco (media_blobs) para garantir disponibilidade
        backend = self.storage.put_bytes(
            storage_key=storage_key,
            storage_scope="private_document",
            mime_type=final_mime,
            content=final_bytes,
            persist_to_db=True,
        )

        def _insert_doc() -> None:
            self.conn.execute(
                """
                INSERT INTO vehicle_documents (
                    id, vehicle_id, draft_id, listing_id, owner_user_id, organization_id,
                    document_category, original_filename, mime_type, byte_size,
                    sha256_hash, storage_scope, storage_backend, storage_key,
                    notes, evidence_level, status, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?,
                    'private_document', ?, ?, ?, 'declared_document', 'active', ?, ?
                )
                """,
                (
                    doc_id,
                    vehicle_id,
                    draft_id,
                    user_id,
                    org_id,
                    category,
                    safe_name,
                    final_mime,
                    len(final_bytes),
                    sha256_hex,
                    backend,
                    storage_key,
                    cleaned_notes,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert_doc)
        return DraftDocumentRead(
            id=doc_id,
            draftId=draft_id,
            vehicleId=vehicle_id,
            listingId=None,
            documentCategory=category,
            originalFilename=safe_name,
            mimeType=final_mime,
            byteSize=len(final_bytes),
            sha256Hash=sha256_hex,
            storageBackend=backend,
            notes=cleaned_notes,
            contentUrl=f"/api/v1/autostudio/documents/{doc_id}/content",
            createdAt=now,
        )

    def read_draft_document_content(
        self, user_id: str, document_id: str
    ) -> tuple[bytes, str, str]:
        row = self.conn.execute(
            """
            SELECT storage_key, mime_type, original_filename, owner_user_id,
                   organization_id, draft_id
            FROM vehicle_documents
            WHERE id = ? AND status = 'active'
            """,
            (document_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Documento não encontrado.")

        owner_id = str(row[3])
        org_id = str(row[4]) if row[4] is not None else None
        allowed = owner_id == user_id or self._is_admin(user_id)
        if not allowed and org_id:
            allowed = self._has_org_membership(org_id, user_id)
        if not allowed:
            raise PermissionDeniedError("Você não tem permissão para acessar este documento.")

        data = self.storage.get_bytes(str(row[0]))
        if data is None:
            raise ResourceNotFoundError("Conteúdo do documento não encontrado.")
        return data, str(row[1]), str(row[2])

    def delete_draft_document(
        self, user_id: str, document_id: str
    ) -> DraftDocumentDeleteRead:
        row = self.conn.execute(
            """
            SELECT id, draft_id, listing_id, storage_key
            FROM vehicle_documents
            WHERE id = ? AND status = 'active'
            """,
            (document_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Documento não encontrado.")
        draft_id = str(row[1]) if row[1] is not None else None
        listing_id = str(row[2]) if row[2] is not None else None
        if listing_id is not None:
            raise BusinessRuleError(
                "Não é possível excluir um documento vinculado a anúncio publicado."
            )
        if draft_id is not None:
            draft_row = self._assert_draft_access(draft_id, user_id)
            if str(draft_row[5]) == "published":
                raise BusinessRuleError(
                    "Não é possível excluir documentos de um rascunho já publicado."
                )
        storage_key = str(row[3])

        def _delete_doc() -> None:
            self.conn.execute("DELETE FROM media_blobs WHERE storage_key = ?", (storage_key,))
            self.conn.execute("DELETE FROM vehicle_documents WHERE id = ?", (document_id,))
            self.conn.commit()

        run_with_lock_retry(_delete_doc)
        return DraftDocumentDeleteRead(deletedDocumentId=document_id, draftId=draft_id)
