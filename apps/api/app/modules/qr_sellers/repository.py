"""Repositório SQL para QR Code, Compartilhamento, Equipe Comercial, WhatsApp e Métricas."""

from __future__ import annotations

import json
import urllib.parse
from datetime import UTC, datetime, timedelta
from typing import Any, Literal, cast
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.autopassport.capture import AutoPassportCaptureService
from app.modules.identity.repository import (
    BusinessRuleError,
    IdentityRepository,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.marketplace.repository import MarketplaceRepository
from app.modules.marketplace.schemas import ListingSummaryRead
from app.modules.org_hierarchy.repository import OrgHierarchyRepository
from app.modules.plan_matrix.repository import PlanMatrixRepository
from app.modules.qr_sellers.constants import (
    BOT_USER_AGENT_RE,
    DEFAULT_WHATSAPP_TEMPLATES,
    QR_VISIT_CONTEXT_LINE,
    UNAVAILABLE_STATUS_MESSAGES,
    generate_public_listing_id,
    generate_share_token,
    normalize_phone_e164,
)
from app.modules.qr_sellers.schemas import (
    AiCommercialOpportunityRead,
    AiCommercialOpportunityScanResponse,
    AvailabilityStatus,
    BatchSheetsRequest,
    BatchSheetsResponse,
    InvitationStatus,
    ListingCommercialUpdateRequest,
    ListingQrMetricsRead,
    ListingShareKitResponse,
    OrgCommercialSettingsRead,
    OrgCommercialSettingsUpdateRequest,
    OrgSellersOverviewResponse,
    PublicListingResolveResponse,
    PublicStoreCardRead,
    QrEventTrackRequest,
    QrEventTrackResponse,
    QrLeadQualifyRequest,
    QrLeadQualifyResponse,
    SellerActivityResponse,
    SellerAssignmentHistoryRead,
    SellerInviteResponse,
    SellerPerformanceMetricsRead,
    SellerStatus,
    SellerTransferVehiclesRequest,
    SellerTransferVehiclesResponse,
    ShareLinkCreateRequest,
    ShareLinkRead,
    ShareSource,
    SheetDataRead,
    StoreBranchMetricsRead,
    StoreBranchSettingsRead,
    StoreHourlyBucketRead,
    StoreListingMetricRow,
    StoreQrMetricsDashboardResponse,
    StoreSellerCreateRequest,
    StoreSellerPublicRead,
    StoreSellerRead,
    StoreSellerUpdateRequest,
    StoreSourceConversionRead,
    WhatsAppContactRequest,
    WhatsAppContactResponse,
    WhatsAppTemplateRead,
    WhatsAppTemplateUpsertRequest,
)


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _parse_iso(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def _rate_window_bucket(now_dt: datetime, window_minutes: int = 1) -> str:
    minute_slot = (now_dt.minute // window_minutes) * window_minutes
    return now_dt.replace(minute=minute_slot, second=0, microsecond=0).strftime("%Y%m%d%H%M")


class QrSellersRepository:
    """Orquestra vendedores, QR Code, links permanentes, WhatsApp e inteligência comercial."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _write_audit(
        self,
        *,
        actor_user_id: str | None,
        organization_id: str | None,
        action: str,
        resource_type: str,
        resource_id: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        self.conn.execute(
            """
            INSERT INTO audit_logs (
                id, actor_user_id, organization_id, action,
                resource_type, resource_id, metadata_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid4()),
                actor_user_id,
                organization_id,
                action,
                resource_type,
                resource_id,
                json.dumps(metadata, ensure_ascii=False) if metadata else None,
                _utc_now(),
            ),
        )

    def _is_platform_admin(self, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND profile_type = 'admin' AND status = 'active'
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return row is not None

    def _require_org_permission(
        self, organization_id: str, user_id: str, permission: str
    ) -> tuple[str, set[str], bool]:
        return OrgHierarchyRepository(self.conn)._require_actor(
            organization_id, user_id, required_permission=permission
        )

    def _resolve_seller_quota(self, organization_id: str) -> tuple[str, int | None]:
        """Consulta cota parametrizada na matriz de planos sem limite fixo no código."""
        PlanMatrixRepository(self.conn).ensure_seeded()
        sub = self.conn.execute(
            """
            SELECT plan_code FROM subscriptions
            WHERE organization_id = ? AND status = 'active'
            ORDER BY created_at DESC LIMIT 1
            """,
            (organization_id,),
        ).fetchone()
        if sub is None:
            return ("unlimited", None)
        plan_code = str(sub[0])
        cell = self.conn.execute(
            """
            SELECT access_mode, quota_limit FROM plan_features
            WHERE plan_code = ? AND feature_key = 'commercial_sellers'
            """,
            (plan_code,),
        ).fetchone()
        if cell is None:
            return ("unlimited", None)
        mode = str(cell[0])
        limit = int(cell[1]) if cell[1] is not None else None
        return (mode, limit)

    def _build_seller_read(self, row: tuple[Any, ...]) -> StoreSellerRead:
        perms: list[str] = []
        if row[13]:
            try:
                perms = [str(p) for p in json.loads(str(row[13]))]
            except json.JSONDecodeError:
                perms = []
        return StoreSellerRead(
            id=str(row[0]),
            organizationId=str(row[1]),
            branchId=str(row[2]) if row[2] is not None else None,
            branchName=str(row[21]) if row[21] is not None else None,
            userId=str(row[3]) if row[3] is not None else None,
            fullName=str(row[4]),
            displayName=str(row[5]),
            email=str(row[6]) if row[6] is not None else None,
            phoneCountryCode=str(row[7]),
            phoneE164=str(row[8]) if row[8] is not None else None,
            whatsappE164=str(row[9]) if row[9] is not None else None,
            profilePhotoUrl=str(row[10]) if row[10] is not None else None,
            jobTitle=str(row[11]),
            managerSellerId=str(row[12]) if row[12] is not None else None,
            orgRoleId=str(row[14]) if row[14] is not None else None,
            orgRoleName=str(row[22]) if row[22] is not None else None,
            permissions=perms,
            invitationStatus=cast(InvitationStatus, str(row[15])),
            invitationToken=str(row[16]) if row[16] is not None else None,
            status=cast(SellerStatus, str(row[17])),
            availabilityStatus=cast(AvailabilityStatus, str(row[18])),
            hiredAt=str(row[19]) if row[19] is not None else None,
            terminatedAt=str(row[20]) if row[20] is not None else None,
            assignedListingsCount=int(row[23] or 0),
            createdAt=str(row[24]),
            updatedAt=str(row[25]),
        )

    def _get_seller_row(self, seller_id: str) -> tuple[Any, ...]:
        row = self.conn.execute(
            """
            SELECT s.id, s.organization_id, s.branch_id, s.user_id,
                   s.full_name, s.display_name, s.email, s.phone_country_code,
                   s.phone_e164, s.whatsapp_e164, s.profile_photo_url, s.job_title,
                   s.manager_seller_id, s.permissions_json, s.org_role_id,
                   s.invitation_status, s.invitation_token, s.status,
                   s.availability_status, s.hired_at, s.terminated_at,
                   b.name, r.name,
                   (SELECT COUNT(*) FROM listings l
                    WHERE l.responsible_seller_id = s.id AND l.status IN ('published', 'reserved')),
                   s.created_at, s.updated_at
            FROM store_sellers s
            LEFT JOIN branches b ON b.id = s.branch_id
            LEFT JOIN org_custom_roles r ON r.id = s.org_role_id
            WHERE s.id = ?
            """,
            (seller_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Vendedor não encontrado.")
        return tuple(row)

    # ------------------------------------------------------------------
    # 1. Equipe Comercial — Gestão de Vendedores e Configurações da Loja
    # ------------------------------------------------------------------

    def get_org_sellers_overview(
        self, organization_id: str, user_id: str
    ) -> OrgSellersOverviewResponse:
        self._require_org_permission(organization_id, user_id, "sellers.view")
        org = self.conn.execute(
            """
            SELECT id, name, commercial_whatsapp, default_seller_id, logo_url
            FROM organizations WHERE id = ?
            """,
            (organization_id,),
        ).fetchone()
        if org is None:
            raise ResourceNotFoundError("Organização não encontrada.")

        branch_rows = self.conn.execute(
            """
            SELECT id, name, city, country_code, commercial_whatsapp, status, is_headquarters
            FROM branches WHERE organization_id = ?
            ORDER BY is_headquarters DESC, name ASC
            """,
            (organization_id,),
        ).fetchall()

        seller_rows = self.conn.execute(
            """
            SELECT s.id, s.organization_id, s.branch_id, s.user_id,
                   s.full_name, s.display_name, s.email, s.phone_country_code,
                   s.phone_e164, s.whatsapp_e164, s.profile_photo_url, s.job_title,
                   s.manager_seller_id, s.permissions_json, s.org_role_id,
                   s.invitation_status, s.invitation_token, s.status,
                   s.availability_status, s.hired_at, s.terminated_at,
                   b.name, r.name,
                   (SELECT COUNT(*) FROM listings l
                    WHERE l.responsible_seller_id = s.id AND l.status IN ('published', 'reserved')),
                   s.created_at, s.updated_at
            FROM store_sellers s
            LEFT JOIN branches b ON b.id = s.branch_id
            LEFT JOIN org_custom_roles r ON r.id = s.org_role_id
            WHERE s.organization_id = ?
            ORDER BY s.status ASC, s.display_name ASC
            """,
            (organization_id,),
        ).fetchall()

        sellers = [self._build_seller_read(tuple(r)) for r in seller_rows]
        active_count = sum(1 for s in sellers if s.status == "active")
        quota_mode, quota_limit = self._resolve_seller_quota(organization_id)

        return OrgSellersOverviewResponse(
            settings=OrgCommercialSettingsRead(
                organizationId=str(org[0]),
                organizationName=str(org[1]),
                commercialWhatsapp=str(org[2]) if org[2] is not None else None,
                defaultSellerId=str(org[3]) if org[3] is not None else None,
                logoUrl=str(org[4]) if org[4] is not None else None,
                sellerQuotaLimit=quota_limit,
                sellerQuotaMode=quota_mode,
                activeSellersCount=active_count,
                branches=[
                    StoreBranchSettingsRead(
                        id=str(b[0]),
                        name=str(b[1]),
                        city=str(b[2]),
                        countryCode=str(b[3]),
                        commercialWhatsapp=str(b[4]) if b[4] is not None else None,
                        status=str(b[5]),
                        isHeadquarters=bool(b[6]),
                    )
                    for b in branch_rows
                ],
            ),
            sellers=sellers,
        )

    def create_seller(
        self, organization_id: str, user_id: str, payload: StoreSellerCreateRequest
    ) -> StoreSellerRead:
        self._require_org_permission(organization_id, user_id, "sellers.manage")

        quota_mode, quota_limit = self._resolve_seller_quota(organization_id)
        if quota_mode == "quota" and quota_limit is not None:
            active_row = self.conn.execute(
                "SELECT COUNT(*) FROM store_sellers "
                "WHERE organization_id = ? AND status = 'active'",
                (organization_id,),
            ).fetchone()
            if active_row and int(active_row[0]) >= quota_limit:
                raise BusinessRuleError(
                    f"Limite de {quota_limit} vendedores ativos atingido pelo plano atual."
                )

        if payload.branch_id:
            br = self.conn.execute(
                "SELECT 1 FROM branches WHERE id = ? AND organization_id = ?",
                (payload.branch_id, organization_id),
            ).fetchone()
            if br is None:
                raise BusinessRuleError("Filial informada não pertence a esta loja.")

        if payload.manager_seller_id:
            mgr = self.conn.execute(
                "SELECT organization_id FROM store_sellers WHERE id = ?",
                (payload.manager_seller_id,),
            ).fetchone()
            if mgr is None or str(mgr[0]) != organization_id:
                raise BusinessRuleError("Superior hierárquico inválido para esta loja.")

        if payload.org_role_id:
            role_row = self.conn.execute(
                "SELECT 1 FROM org_custom_roles WHERE id = ? AND organization_id = ?",
                (payload.org_role_id, organization_id),
            ).fetchone()
            if role_row is None:
                raise BusinessRuleError("Cargo RBAC inválido para esta organização.")

        try:
            phone_e164 = normalize_phone_e164(payload.phone, payload.phone_country_code)
            whatsapp_raw = payload.whatsapp or payload.phone
            whatsapp_e164 = normalize_phone_e164(whatsapp_raw, payload.phone_country_code)
        except ValueError as exc:
            raise BusinessRuleError(str(exc)) from exc

        seller_id = str(uuid4())
        now = _utc_now()
        display_name = (payload.display_name or payload.full_name).strip()

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO store_sellers (
                    id, organization_id, branch_id, user_id, full_name, display_name, email,
                    phone_country_code, phone_e164, whatsapp_e164, profile_photo_url, job_title,
                    manager_seller_id, org_role_id, permissions_json, invitation_status,
                    invitation_token, status, availability_status, hired_at, terminated_at,
                    created_at, updated_at
                ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_invited',
                          NULL, 'active', ?, ?, NULL, ?, ?)
                """,
                (
                    seller_id,
                    organization_id,
                    payload.branch_id,
                    payload.full_name.strip(),
                    display_name,
                    payload.email.strip().lower() if payload.email else None,
                    payload.phone_country_code.strip() or "+55",
                    phone_e164,
                    whatsapp_e164,
                    payload.profile_photo_url.strip() if payload.profile_photo_url else None,
                    payload.job_title.strip(),
                    payload.manager_seller_id,
                    payload.org_role_id,
                    json.dumps(payload.permissions),
                    payload.availability_status,
                    payload.hired_at or now,
                    now,
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=organization_id,
                action="store_seller_created",
                resource_type="store_seller",
                resource_id=seller_id,
                metadata={"displayName": display_name, "branchId": payload.branch_id},
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return self._build_seller_read(self._get_seller_row(seller_id))

    def _assert_no_seller_cycle(
        self, organization_id: str, seller_id: str, candidate_manager_id: str | None
    ) -> None:
        if candidate_manager_id is None:
            return
        if candidate_manager_id == seller_id:
            raise BusinessRuleError("Vendedor não pode ser superior de si mesmo.")
        visited = {seller_id}
        curr: str | None = candidate_manager_id
        while curr:
            if curr in visited:
                raise BusinessRuleError("Ciclo hierárquico detectado na equipe comercial.")
            visited.add(curr)
            row = self.conn.execute(
                "SELECT organization_id, manager_seller_id FROM store_sellers WHERE id = ?",
                (curr,),
            ).fetchone()
            if row is None or str(row[0]) != organization_id:
                raise BusinessRuleError("Superior hierárquico inválido para esta organização.")
            curr = str(row[1]) if row[1] is not None else None

    def update_seller(
        self,
        organization_id: str,
        seller_id: str,
        user_id: str,
        payload: StoreSellerUpdateRequest,
    ) -> StoreSellerRead:
        self._require_org_permission(organization_id, user_id, "sellers.manage")
        existing = self._get_seller_row(seller_id)
        if str(existing[1]) != organization_id:
            raise PermissionDeniedError("Vendedor pertence a outra organização.")

        fields = payload.model_fields_set
        cc = payload.phone_country_code or str(existing[7])
        try:
            phone_e164 = (
                normalize_phone_e164(payload.phone, cc)
                if "phone" in fields
                else (str(existing[8]) if existing[8] is not None else None)
            )
            whatsapp_e164 = (
                normalize_phone_e164(payload.whatsapp, cc)
                if "whatsapp" in fields
                else (str(existing[9]) if existing[9] is not None else None)
            )
        except ValueError as exc:
            raise BusinessRuleError(str(exc)) from exc

        branch_id = payload.branch_id if "branch_id" in fields else existing[2]
        if branch_id:
            br = self.conn.execute(
                "SELECT 1 FROM branches WHERE id = ? AND organization_id = ?",
                (branch_id, organization_id),
            ).fetchone()
            if br is None:
                raise BusinessRuleError("Filial informada não pertence a esta loja.")

        manager_id = payload.manager_seller_id if "manager_seller_id" in fields else existing[12]
        self._assert_no_seller_cycle(organization_id, seller_id, manager_id)

        org_role_id = payload.org_role_id if "org_role_id" in fields else existing[14]
        if org_role_id:
            rr = self.conn.execute(
                "SELECT 1 FROM org_custom_roles WHERE id = ? AND organization_id = ?",
                (org_role_id, organization_id),
            ).fetchone()
            if rr is None:
                raise BusinessRuleError("Cargo RBAC inválido.")

        new_status = payload.status or str(existing[17])
        now = _utc_now()
        terminated_at = (
            (payload.terminated_at or now)
            if new_status == "inactive" and str(existing[17]) == "active"
            else (None if new_status == "active" else existing[20])
        )
        new_avail = payload.availability_status or (
            "unavailable" if new_status == "inactive" else str(existing[18])
        )

        def _upd() -> None:
            self.conn.execute(
                """
                UPDATE store_sellers
                SET full_name = ?, display_name = ?, email = ?, phone_country_code = ?,
                    phone_e164 = ?, whatsapp_e164 = ?, profile_photo_url = ?, branch_id = ?,
                    job_title = ?, manager_seller_id = ?, org_role_id = ?, permissions_json = ?,
                    hired_at = ?, terminated_at = ?, status = ?, availability_status = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.full_name.strip() if payload.full_name else str(existing[4]),
                    payload.display_name.strip() if payload.display_name else str(existing[5]),
                    payload.email.strip().lower()
                    if "email" in fields and payload.email
                    else existing[6],
                    cc,
                    phone_e164,
                    whatsapp_e164,
                    payload.profile_photo_url.strip()
                    if "profile_photo_url" in fields and payload.profile_photo_url
                    else existing[10],
                    branch_id,
                    payload.job_title.strip() if payload.job_title else str(existing[11]),
                    manager_id,
                    org_role_id,
                    json.dumps(payload.permissions)
                    if payload.permissions is not None
                    else existing[13],
                    payload.hired_at if "hired_at" in fields else existing[19],
                    terminated_at,
                    new_status,
                    new_avail,
                    now,
                    seller_id,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=organization_id,
                action="store_seller_updated",
                resource_type="store_seller",
                resource_id=seller_id,
                metadata={"status": new_status, "availabilityStatus": new_avail},
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        return self._build_seller_read(self._get_seller_row(seller_id))

    def invite_seller(
        self, organization_id: str, seller_id: str, user_id: str
    ) -> SellerInviteResponse:
        self._require_org_permission(organization_id, user_id, "sellers.manage")
        existing = self._get_seller_row(seller_id)
        if str(existing[1]) != organization_id:
            raise PermissionDeniedError("Vendedor pertence a outra organização.")
        email = str(existing[6]) if existing[6] else None
        if not email:
            raise BusinessRuleError("Informe um e-mail no cadastro do vendedor antes de convidar.")

        matched_user = self.conn.execute(
            "SELECT id FROM user WHERE LOWER(email) = LOWER(?) LIMIT 1",
            (email,),
        ).fetchone()
        now = _utc_now()
        token = f"inv_{uuid4().hex[:16]}"
        linked_now = False

        def _inv() -> None:
            nonlocal linked_now
            if matched_user is not None:
                target_uid = str(matched_user[0])
                already_linked = self.conn.execute(
                    """
                    SELECT id FROM store_sellers
                    WHERE organization_id = ? AND user_id = ? AND id != ?
                    """,
                    (organization_id, target_uid, seller_id),
                ).fetchone()
                if already_linked is None:
                    self.conn.execute(
                        """
                        UPDATE store_sellers
                        SET user_id = ?, invitation_status = 'linked',
                            invitation_token = NULL, updated_at = ?
                        WHERE id = ?
                        """,
                        (target_uid, now, seller_id),
                    )
                    linked_now = True
                    # Garante membership se não existir
                    mem_exists = self.conn.execute(
                        "SELECT id FROM memberships WHERE organization_id = ? AND user_id = ?",
                        (organization_id, target_uid),
                    ).fetchone()
                    if mem_exists is None:
                        IdentityRepository(self.conn).ensure_rbac_seeds()
                        self.conn.execute(
                            """
                            INSERT INTO memberships (
                                id, organization_id, user_id, role_id, branch_id,
                                status, created_at, updated_at
                            ) VALUES (?, ?, ?, 'member', ?, 'active', ?, ?)
                            """,
                            (str(uuid4()), organization_id, target_uid, existing[2], now, now),
                        )
                else:
                    self.conn.execute(
                        """
                        UPDATE store_sellers
                        SET invitation_status = 'invited', invitation_token = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (token, now, seller_id),
                    )
            else:
                self.conn.execute(
                    """
                    UPDATE store_sellers
                    SET invitation_status = 'invited', invitation_token = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (token, now, seller_id),
                )

            self.conn.execute(
                """
                INSERT INTO outbox_events (
                    id, channel, recipient_user_id, payload_json, status, created_at
                ) VALUES (?, 'seller_invite_email', ?, ?, 'sandbox_logged', ?)
                """,
                (
                    str(uuid4()),
                    str(matched_user[0]) if matched_user else None,
                    json.dumps({"sellerId": seller_id, "email": email, "token": token}),
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=organization_id,
                action="store_seller_invited",
                resource_type="store_seller",
                resource_id=seller_id,
                metadata={"linkedImmediately": linked_now, "email": email},
            )
            self.conn.commit()

        run_with_lock_retry(_inv)
        seller = self._build_seller_read(self._get_seller_row(seller_id))
        return SellerInviteResponse(
            seller=seller,
            linkedImmediately=linked_now,
            sandboxNotice=(
                "Conta localizada e vinculada automaticamente à equipe."
                if linked_now
                else "Convite sandbox registrado em outbox_events (NOTIFICATIONS_TEST_MODE=true)."
            ),
        )

    def transfer_seller_vehicles(
        self,
        organization_id: str,
        from_seller_id: str,
        user_id: str,
        payload: SellerTransferVehiclesRequest,
    ) -> SellerTransferVehiclesResponse:
        self._require_org_permission(organization_id, user_id, "sellers.manage")
        from_row = self._get_seller_row(from_seller_id)
        to_row = self._get_seller_row(payload.target_seller_id)
        if str(from_row[1]) != organization_id or str(to_row[1]) != organization_id:
            raise PermissionDeniedError(
                "Transferência permitida somente entre vendedores da mesma loja."
            )
        if str(to_row[17]) != "active":
            raise BusinessRuleError("Vendedor de destino precisa estar ativo.")
        if from_seller_id == payload.target_seller_id:
            raise BusinessRuleError("Selecione um vendedor de destino diferente.")

        if payload.listing_ids:
            placeholders = ",".join("?" for _ in payload.listing_ids)
            target_rows = self.conn.execute(
                f"""
                SELECT id, responsible_seller_id, backup_seller_id
                FROM listings
                WHERE organization_id = ? AND id IN ({placeholders})
                  AND responsible_seller_id = ?
                """,
                (organization_id, *payload.listing_ids, from_seller_id),
            ).fetchall()
        else:
            target_rows = self.conn.execute(
                """
                SELECT id, responsible_seller_id, backup_seller_id
                FROM listings
                WHERE organization_id = ? AND responsible_seller_id = ?
                """,
                (organization_id, from_seller_id),
            ).fetchall()

        now = _utc_now()
        transferred_ids = [str(r[0]) for r in target_rows]

        def _tx() -> None:
            for r in target_rows:
                lid = str(r[0])
                prev_backup = str(r[2]) if r[2] is not None else None
                new_backup = None if prev_backup == payload.target_seller_id else prev_backup
                self.conn.execute(
                    """
                    UPDATE listings
                    SET responsible_seller_id = ?, backup_seller_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (payload.target_seller_id, new_backup, now, lid),
                )
                self.conn.execute(
                    """
                    INSERT INTO seller_assignment_history (
                        id, listing_id, organization_id, previous_seller_id, new_seller_id,
                        previous_backup_seller_id, new_backup_seller_id,
                        changed_by_user_id, change_reason, assigned_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        lid,
                        organization_id,
                        from_seller_id,
                        payload.target_seller_id,
                        prev_backup,
                        new_backup,
                        user_id,
                        payload.reason.strip(),
                        now,
                    ),
                )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=organization_id,
                action="seller_vehicles_transferred",
                resource_type="store_seller",
                resource_id=from_seller_id,
                metadata={
                    "toSellerId": payload.target_seller_id,
                    "count": len(transferred_ids),
                },
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return SellerTransferVehiclesResponse(
            transferredCount=len(transferred_ids),
            transferredListingIds=transferred_ids,
            fromSellerId=from_seller_id,
            toSellerId=payload.target_seller_id,
            publicUrlsPreserved=True,
        )

    def get_seller_activity(
        self, organization_id: str, seller_id: str, user_id: str
    ) -> SellerActivityResponse:
        self._require_org_permission(organization_id, user_id, "sellers.view")
        row = self._get_seller_row(seller_id)
        if str(row[1]) != organization_id:
            raise PermissionDeniedError("Vendedor pertence a outra organização.")
        seller = self._build_seller_read(row)

        mkt_repo = MarketplaceRepository(self.conn)
        listing_rows = self.conn.execute(
            "SELECT id FROM listings WHERE responsible_seller_id = ? ORDER BY updated_at DESC",
            (seller_id,),
        ).fetchall()
        assigned_listings: list[ListingSummaryRead] = []
        for lr in listing_rows:
            matched = mkt_repo._query_listing_rows(listing_id=str(lr[0]))
            if matched:
                assigned_listings.append(mkt_repo._row_to_summary(tuple(matched[0]), criteria=None))

        hist_rows = self.conn.execute(
            """
            SELECT h.id, h.listing_id, l.title, l.public_id,
                   h.previous_seller_id, ps.display_name,
                   h.new_seller_id, ns.display_name,
                   h.change_reason, h.assigned_at
            FROM seller_assignment_history h
            JOIN listings l ON l.id = h.listing_id
            LEFT JOIN store_sellers ps ON ps.id = h.previous_seller_id
            LEFT JOIN store_sellers ns ON ns.id = h.new_seller_id
            WHERE h.organization_id = ?
              AND (h.previous_seller_id = ? OR h.new_seller_id = ?)
            ORDER BY h.assigned_at DESC
            LIMIT 50
            """,
            (organization_id, seller_id, seller_id),
        ).fetchall()

        return SellerActivityResponse(
            seller=seller,
            assignedListings=assigned_listings,
            assignmentHistory=[
                SellerAssignmentHistoryRead(
                    id=str(hr[0]),
                    listingId=str(hr[1]),
                    listingTitle=str(hr[2]),
                    publicId=str(hr[3]) if hr[3] is not None else None,
                    previousSellerId=str(hr[4]) if hr[4] is not None else None,
                    previousSellerName=str(hr[5]) if hr[5] is not None else None,
                    newSellerId=str(hr[6]) if hr[6] is not None else None,
                    newSellerName=str(hr[7]) if hr[7] is not None else None,
                    changeReason=str(hr[8]) if hr[8] is not None else None,
                    assignedAt=str(hr[9]),
                )
                for hr in hist_rows
            ],
        )

    def update_commercial_settings(
        self,
        organization_id: str,
        user_id: str,
        payload: OrgCommercialSettingsUpdateRequest,
    ) -> OrgCommercialSettingsRead:
        self._require_org_permission(organization_id, user_id, "sellers.manage")
        try:
            org_wa = (
                normalize_phone_e164(payload.commercial_whatsapp, "+55")
                if "commercial_whatsapp" in payload.model_fields_set
                else None
            )
        except ValueError as exc:
            raise BusinessRuleError(str(exc)) from exc

        if payload.default_seller_id:
            sr = self.conn.execute(
                "SELECT organization_id, status FROM store_sellers WHERE id = ?",
                (payload.default_seller_id,),
            ).fetchone()
            if sr is None or str(sr[0]) != organization_id or str(sr[1]) != "active":
                raise BusinessRuleError("Vendedor padrão deve ser ativo e pertencer à loja.")

        now = _utc_now()
        fields = payload.model_fields_set

        def _upd() -> None:
            cur_org = self.conn.execute(
                "SELECT commercial_whatsapp, default_seller_id, logo_url "
                "FROM organizations WHERE id = ?",
                (organization_id,),
            ).fetchone()
            final_wa = org_wa if "commercial_whatsapp" in fields else cur_org[0]
            final_def = (
                payload.default_seller_id if "default_seller_id" in fields else cur_org[1]
            )
            final_logo = payload.logo_url if "logo_url" in fields else cur_org[2]
            self.conn.execute(
                """
                UPDATE organizations
                SET commercial_whatsapp = ?, default_seller_id = ?, logo_url = ?, updated_at = ?
                WHERE id = ?
                """,
                (final_wa, final_def, final_logo, now, organization_id),
            )
            if payload.branch_whatsapps:
                for bid, b_phone in payload.branch_whatsapps.items():
                    try:
                        norm_b = normalize_phone_e164(b_phone, "+55")
                    except ValueError as exc:
                        raise BusinessRuleError(str(exc)) from exc
                    self.conn.execute(
                        """
                        UPDATE branches
                        SET commercial_whatsapp = ?, updated_at = ?
                        WHERE id = ? AND organization_id = ?
                        """,
                        (norm_b, now, bid, organization_id),
                    )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=organization_id,
                action="org_commercial_settings_updated",
                resource_type="organization",
                resource_id=organization_id,
                metadata={"defaultSellerId": final_def},
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        return self.get_org_sellers_overview(organization_id, user_id).settings

    # ------------------------------------------------------------------
    # 2. Compartilhamento, QR Code Permanente, Fichas e Edição Comercial
    # ------------------------------------------------------------------

    def _assert_listing_manage_access(
        self, listing_id: str, user_id: str
    ) -> tuple[str, str | None, str | None, str | None]:
        row = self.conn.execute(
            """
            SELECT owner_user_id, organization_id, responsible_seller_id, backup_seller_id
            FROM listings WHERE id = ?
            """,
            (listing_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        owner_id = str(row[0])
        org_id = str(row[1]) if row[1] is not None else None
        if org_id:
            self._require_org_permission(org_id, user_id, "listings.publish")
        elif owner_id != user_id and not self._is_platform_admin(user_id):
            raise PermissionDeniedError("Você não tem permissão para gerenciar este anúncio.")
        return (
            owner_id,
            org_id,
            str(row[2]) if row[2] is not None else None,
            str(row[3]) if row[3] is not None else None,
        )

    def _ensure_listing_public_qr(
        self, listing_id: str, actor_user_id: str | None = None
    ) -> tuple[str, str, str]:
        """Garante que o anúncio tenha public_id, share_link qr_vehicle e qr_code."""
        row = self.conn.execute(
            "SELECT public_id, responsible_seller_id, owner_user_id FROM listings WHERE id = ?",
            (listing_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        public_id = str(row[0]) if row[0] is not None else None
        resp_seller_id = str(row[1]) if row[1] is not None else None
        owner_id = str(row[2])
        now = _utc_now()

        if not public_id:
            public_id = generate_public_listing_id()
            while (
                self.conn.execute(
                    "SELECT 1 FROM listings WHERE public_id = ?", (public_id,)
                ).fetchone()
                is not None
            ):
                public_id = generate_public_listing_id()

            def _backfill_pid() -> None:
                self.conn.execute(
                    "UPDATE listings SET public_id = ? WHERE id = ? AND public_id IS NULL",
                    (public_id, listing_id),
                )
                self.conn.commit()

            run_with_lock_retry(_backfill_pid)

        share_row = self.conn.execute(
            """
            SELECT id, public_token FROM listing_share_links
            WHERE listing_id = ? AND source = 'qr_vehicle' AND status = 'active'
            ORDER BY created_at ASC LIMIT 1
            """,
            (listing_id,),
        ).fetchone()
        if share_row is None:
            share_id = str(uuid4())
            token = generate_share_token()
            qr_id = str(uuid4())

            def _create_qr() -> None:
                self.conn.execute(
                    """
                    INSERT INTO listing_share_links (
                        id, listing_id, public_token, source, seller_id,
                        created_by_user_id, status, created_at
                    ) VALUES (?, ?, ?, 'qr_vehicle', ?, ?, 'active', ?)
                    """,
                    (share_id, listing_id, token, resp_seller_id, actor_user_id or owner_id, now),
                )
                self.conn.execute(
                    """
                    INSERT INTO listing_qr_codes (
                        id, listing_id, share_link_id, qr_type, status, created_at, updated_at
                    ) VALUES (?, ?, ?, 'vehicle_windshield', 'active', ?, ?)
                    """,
                    (qr_id, listing_id, share_id, now, now),
                )
                self.conn.commit()

            run_with_lock_retry(_create_qr)
            return public_id, token, qr_id

        qr_row = self.conn.execute(
            "SELECT id FROM listing_qr_codes WHERE listing_id = ? LIMIT 1",
            (listing_id,),
        ).fetchone()
        if qr_row is None:
            qr_id = str(uuid4())

            def _create_qr_only() -> None:
                self.conn.execute(
                    """
                    INSERT INTO listing_qr_codes (
                        id, listing_id, share_link_id, qr_type, status, created_at, updated_at
                    ) VALUES (?, ?, ?, 'vehicle_windshield', 'active', ?, ?)
                    """,
                    (qr_id, listing_id, str(share_row[0]), now, now),
                )
                self.conn.commit()

            run_with_lock_retry(_create_qr_only)
        else:
            qr_id = str(qr_row[0])
        return public_id, str(share_row[1]), qr_id

    def _build_sheet_data(self, listing_id: str) -> SheetDataRead:
        public_id, qr_token, _ = self._ensure_listing_public_qr(listing_id)
        mkt = MarketplaceRepository(self.conn)
        rows = mkt._query_listing_rows(listing_id=listing_id)
        if not rows:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        summary = mkt._row_to_summary(tuple(rows[0]), criteria=None)

        extra = self.conn.execute(
            """
            SELECT v.manufacture_year,
                   rs.whatsapp_e164,
                   b.commercial_whatsapp,
                   o.commercial_whatsapp
            FROM listings l
            JOIN vehicles v ON v.id = l.vehicle_id
            LEFT JOIN store_sellers rs ON rs.id = l.responsible_seller_id
            LEFT JOIN branches b ON b.id = l.branch_id
            LEFT JOIN organizations o ON o.id = l.organization_id
            WHERE l.id = ?
            """,
            (listing_id,),
        ).fetchone()

        public_path = f"/v/{public_id}"
        qr_target_path = f"{public_path}?src=qr_vehicle&st={qr_token}"
        seller_phone = None
        if extra:
            seller_phone = (
                str(extra[1])
                if extra[1]
                else (str(extra[2]) if extra[2] else (str(extra[3]) if extra[3] else None))
            )

        return SheetDataRead(
            listingId=listing_id,
            publicId=public_id,
            publicPath=public_path,
            qrTargetPath=qr_target_path,
            title=summary.title,
            makeName=summary.make_name,
            modelName=summary.model_name,
            trimName=summary.trim_name,
            manufactureYear=int(extra[0]) if extra and extra[0] is not None else None,
            modelYear=summary.model_year,
            odometerKm=summary.odometer_km,
            fuelType=summary.fuel_type,
            transmissionType=summary.transmission_type,
            powerHp=summary.power_hp,
            amountMinor=summary.amount_minor,
            currencyCode=summary.currency_code,
            stockCode=summary.stock_code,
            organizationName=summary.organization_name,
            organizationLogoUrl=summary.organization_logo_url,
            branchName=summary.branch_name,
            responsibleSellerName=(
                summary.responsible_seller.display_name if summary.responsible_seller else None
            ),
            responsibleSellerPhone=seller_phone,
            coverImageUrl=summary.cover_image_url,
            sheetGeneratedAt=summary.sheet_generated_at,
            sheetGeneratedCount=summary.sheet_generated_count,
            callToActionPt="Escaneie o QR Code e conheça todos os detalhes deste veículo.",
            callToActionEs="Escanea el código QR y conoce todos los detalles de este vehículo.",
        )

    def get_share_kit(self, listing_id: str, user_id: str) -> ListingShareKitResponse:
        self._assert_listing_manage_access(listing_id, user_id)
        public_id, qr_token, qr_code_id = self._ensure_listing_public_qr(listing_id, user_id)
        links = self.conn.execute(
            """
            SELECT id, listing_id, public_token, source, seller_id, status, created_at
            FROM listing_share_links
            WHERE listing_id = ? AND status = 'active'
            ORDER BY created_at ASC
            """,
            (listing_id,),
        ).fetchall()
        sheet = self._build_sheet_data(listing_id)

        listing_meta = self.conn.execute(
            "SELECT responsible_seller_id, backup_seller_id FROM listings WHERE id = ?",
            (listing_id,),
        ).fetchone()
        resp_seller = (
            self._get_public_seller_badge(str(listing_meta[0]))
            if listing_meta and listing_meta[0] is not None
            else None
        )
        bak_seller = (
            self._get_public_seller_badge(str(listing_meta[1]))
            if listing_meta and listing_meta[1] is not None
            else None
        )

        return ListingShareKitResponse(
            listingId=listing_id,
            publicId=public_id,
            publicPath=f"/v/{public_id}",
            qrTargetPath=f"/v/{public_id}?src=qr_vehicle&st={qr_token}",
            qrCodeId=qr_code_id,
            shareLinks=[
                ShareLinkRead(
                    id=str(r[0]),
                    listingId=str(r[1]),
                    publicToken=str(r[2]),
                    source=cast(ShareSource, str(r[3])),
                    sellerId=str(r[4]) if r[4] is not None else None,
                    relativeUrl=f"/v/{public_id}?src={r[3]}&st={r[2]}",
                    status=str(r[5]),
                    createdAt=str(r[6]),
                )
                for r in links
            ],
            responsibleSeller=resp_seller,
            backupSeller=bak_seller,
            sheetData=sheet,
        )

    def create_share_link(
        self, listing_id: str, user_id: str, payload: ShareLinkCreateRequest
    ) -> ShareLinkRead:
        _, org_id, resp_seller_id, _ = self._assert_listing_manage_access(listing_id, user_id)
        public_id, _, _ = self._ensure_listing_public_qr(listing_id, user_id)
        seller_id = payload.seller_id or resp_seller_id
        if seller_id and org_id:
            sr = self.conn.execute(
                "SELECT organization_id FROM store_sellers WHERE id = ?", (seller_id,)
            ).fetchone()
            if sr is None or str(sr[0]) != org_id:
                raise BusinessRuleError("Vendedor informado não pertence à loja do anúncio.")

        link_id = str(uuid4())
        token = generate_share_token()
        now = _utc_now()

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO listing_share_links (
                    id, listing_id, public_token, source, seller_id,
                    created_by_user_id, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
                """,
                (link_id, listing_id, token, payload.source, seller_id, user_id, now),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return ShareLinkRead(
            id=link_id,
            listingId=listing_id,
            publicToken=token,
            source=payload.source,
            sellerId=seller_id,
            relativeUrl=f"/v/{public_id}?src={payload.source}&st={token}",
            status="active",
            createdAt=now,
        )

    def mark_sheet_generated(
        self, listing_id: str, user_id: str, format_code: str = "sheet_a4"
    ) -> SheetDataRead:
        _, org_id, _, _ = self._assert_listing_manage_access(listing_id, user_id)
        now = _utc_now()

        def _mark() -> None:
            self.conn.execute(
                """
                UPDATE listings
                SET sheet_generated_at = ?,
                    sheet_generated_count = COALESCE(sheet_generated_count, 0) + 1,
                    updated_at = ?
                WHERE id = ?
                """,
                (now, now, listing_id),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="commercial_sheet_generated",
                resource_type="listing",
                resource_id=listing_id,
                metadata={"formatCode": format_code},
            )
            self.conn.commit()

        run_with_lock_retry(_mark)
        return self._build_sheet_data(listing_id)

    def generate_batch_sheets(
        self, organization_id: str, user_id: str, payload: BatchSheetsRequest
    ) -> BatchSheetsResponse:
        self._require_org_permission(organization_id, user_id, "listings.publish")
        placeholders = ",".join("?" for _ in payload.listing_ids)
        rows = self.conn.execute(
            f"""
            SELECT id FROM listings
            WHERE organization_id = ? AND id IN ({placeholders})
            """,
            (organization_id, *payload.listing_ids),
        ).fetchall()
        found_ids = [str(r[0]) for r in rows]
        if len(found_ids) != len(set(payload.listing_ids)):
            raise PermissionDeniedError(
                "Um ou mais anúncios selecionados não pertencem a esta loja."
            )

        now = _utc_now()

        def _mark_all() -> None:
            for lid in found_ids:
                self.conn.execute(
                    """
                    UPDATE listings
                    SET sheet_generated_at = ?,
                        sheet_generated_count = COALESCE(sheet_generated_count, 0) + 1,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (now, now, lid),
                )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=organization_id,
                action="commercial_sheets_batch_generated",
                resource_type="organization",
                resource_id=organization_id,
                metadata={"count": len(found_ids), "formatCode": payload.format_code},
            )
            self.conn.commit()

        run_with_lock_retry(_mark_all)
        return BatchSheetsResponse(
            items=[self._build_sheet_data(lid) for lid in found_ids],
            administrativeNotice=(
                "Indicador administrativo: registra a geração/exportação da ficha comercial; "
                "não presume instalação física no veículo."
            ),
        )

    def update_listing_commercial(
        self, listing_id: str, user_id: str, payload: ListingCommercialUpdateRequest
    ) -> ListingSummaryRead:
        """Atualiza preço, descrição, odômetro ou vendedor mantendo public_id/QR."""
        _, org_id, prev_resp_seller_id, prev_backup_seller_id = self._assert_listing_manage_access(
            listing_id, user_id
        )
        cur = self.conn.execute(
            "SELECT vehicle_id, branch_id, status FROM listings WHERE id = ?",
            (listing_id,),
        ).fetchone()
        if cur is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        vehicle_id = str(cur[0])
        fields = payload.model_fields_set

        new_resp = (
            payload.responsible_seller_id
            if "responsible_seller_id" in fields
            else prev_resp_seller_id
        )
        new_backup = (
            payload.backup_seller_id
            if "backup_seller_id" in fields
            else prev_backup_seller_id
        )
        new_branch = payload.branch_id if "branch_id" in fields else cur[1]

        if org_id:
            if new_branch:
                br = self.conn.execute(
                    "SELECT 1 FROM branches WHERE id = ? AND organization_id = ?",
                    (new_branch, org_id),
                ).fetchone()
                if br is None:
                    raise BusinessRuleError("Filial selecionada não pertence à loja.")
            for label, sid, changed in (
                ("Vendedor responsável", new_resp, new_resp != prev_resp_seller_id),
                ("Vendedor substituto", new_backup, new_backup != prev_backup_seller_id),
            ):
                if sid is None or not changed:
                    continue
                sr = self.conn.execute(
                    "SELECT organization_id, status FROM store_sellers WHERE id = ?",
                    (sid,),
                ).fetchone()
                if sr is None or str(sr[0]) != org_id:
                    raise PermissionDeniedError(f"{label} não pertence a esta loja.")
                if str(sr[1]) != "active":
                    raise BusinessRuleError(f"{label} precisa estar ativo para receber atribuição.")
            if new_resp and new_backup and new_resp == new_backup:
                if "backup_seller_id" not in fields:
                    new_backup = None
                else:
                    raise BusinessRuleError(
                        "Vendedor substituto deve ser diferente do responsável."
                    )
        else:
            new_resp = None
            new_backup = None
            new_branch = None

        now = _utc_now()
        self._ensure_listing_public_qr(listing_id, user_id)

        def _upd() -> None:
            if payload.amount_minor is not None:
                cur_price = self.conn.execute(
                    "SELECT currency_code FROM listing_prices "
                    "WHERE listing_id = ? AND is_current = 1",
                    (listing_id,),
                ).fetchone()
                currency = str(cur_price[0]) if cur_price else "BRL"
                self.conn.execute(
                    "UPDATE listing_prices SET is_current = 0 WHERE listing_id = ?",
                    (listing_id,),
                )
                self.conn.execute(
                    """
                    INSERT INTO listing_prices (
                        id, listing_id, amount_minor, currency_code,
                        fx_rate_micros, fx_quoted_at, is_current, recorded_at
                    ) VALUES (?, ?, ?, ?, NULL, NULL, 1, ?)
                    """,
                    (str(uuid4()), listing_id, payload.amount_minor, currency, now),
                )
                AutoPassportCaptureService(self.conn).capture_listing_price_changed(
                    listing_id=listing_id,
                    new_amount_minor=payload.amount_minor,
                    currency_code=currency,
                    actor_user_id=user_id,
                    commit=False,
                )

            if payload.odometer_km is not None:
                self.conn.execute(
                    "UPDATE vehicles SET current_odometer_km = ?, updated_at = ? WHERE id = ?",
                    (payload.odometer_km, now, vehicle_id),
                )

            self.conn.execute(
                """
                UPDATE listings
                SET description = COALESCE(?, description),
                    branch_id = ?,
                    responsible_seller_id = ?,
                    backup_seller_id = ?,
                    stock_code = CASE WHEN ? THEN ? ELSE stock_code END,
                    status = COALESCE(?, status),
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.description.strip() if payload.description else None,
                    new_branch,
                    new_resp,
                    new_backup,
                    1 if "stock_code" in fields else 0,
                    payload.stock_code.strip() if payload.stock_code else None,
                    payload.status,
                    now,
                    listing_id,
                ),
            )

            if new_resp != prev_resp_seller_id or new_backup != prev_backup_seller_id:
                self.conn.execute(
                    """
                    INSERT INTO seller_assignment_history (
                        id, listing_id, organization_id, previous_seller_id, new_seller_id,
                        previous_backup_seller_id, new_backup_seller_id,
                        changed_by_user_id, change_reason, assigned_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        listing_id,
                        org_id,
                        prev_resp_seller_id,
                        new_resp,
                        prev_backup_seller_id,
                        new_backup,
                        user_id,
                        payload.change_reason or "commercial_update",
                        now,
                    ),
                )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="listing_commercial_updated",
                resource_type="listing",
                resource_id=listing_id,
                metadata={
                    "priceUpdated": payload.amount_minor is not None,
                    "sellerChanged": new_resp != prev_resp_seller_id,
                    "status": payload.status,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        mkt = MarketplaceRepository(self.conn)
        matched = mkt._query_listing_rows(listing_id=listing_id)
        return mkt._row_to_summary(tuple(matched[0]), criteria=None)

    def _get_public_seller_badge(self, seller_id: str | None) -> StoreSellerPublicRead | None:
        if not seller_id:
            return None
        row = self.conn.execute(
            """
            SELECT id, display_name, job_title, profile_photo_url, availability_status, status
            FROM store_sellers WHERE id = ?
            """,
            (seller_id,),
        ).fetchone()
        if row is None:
            return None
        return StoreSellerPublicRead(
            id=str(row[0]),
            displayName=str(row[1]),
            jobTitle=str(row[2]),
            profilePhotoUrl=str(row[3]) if row[3] is not None else None,
            availabilityStatus=cast(AvailabilityStatus, str(row[4])),
            status=cast(SellerStatus, str(row[5])),
        )

    def resolve_public_listing(
        self, identifier: str, locale: Literal["pt-BR", "es-PY"] = "pt-BR"
    ) -> PublicListingResolveResponse:
        """Resolve URL pública por public_id, id ou slug e trata estados indisponíveis."""
        row = self.conn.execute(
            """
            SELECT l.id, l.public_id, l.status, l.title, l.organization_id,
                   l.branch_id, l.city, l.region_label, l.country_code,
                   l.responsible_seller_id, v.model_year,
                   o.name, o.logo_url, b.name,
                   EXISTS(
                     SELECT 1 FROM verification_badges vb
                     WHERE vb.subject_type = 'branch'
                       AND vb.subject_id = l.branch_id
                       AND vb.badge_code = 'physical_store_verified'
                       AND vb.status = 'active'
                   )
            FROM listings l
            JOIN vehicles v ON v.id = l.vehicle_id
            LEFT JOIN organizations o ON o.id = l.organization_id
            LEFT JOIN branches b ON b.id = l.branch_id
            WHERE l.public_id = ? OR l.id = ? OR l.slug = ?
            LIMIT 1
            """,
            (identifier, identifier, identifier),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")

        listing_id = str(row[0])
        public_id, _, _ = self._ensure_listing_public_qr(listing_id)
        status_val = str(row[2])
        org_id = str(row[4]) if row[4] is not None else None

        mkt = MarketplaceRepository(self.conn)
        similar_listings: list[ListingSummaryRead] = []
        if org_id:
            other_rows = self.conn.execute(
                """
                SELECT id FROM listings
                WHERE organization_id = ? AND id != ? AND status = 'published'
                ORDER BY published_at DESC LIMIT 6
                """,
                (org_id, listing_id),
            ).fetchall()
            for orow in other_rows:
                matched = mkt._query_listing_rows(listing_id=str(orow[0]))
                if matched:
                    similar_listings.append(mkt._row_to_summary(tuple(matched[0]), criteria=None))

        store_card = PublicStoreCardRead(
            organizationId=org_id,
            name=str(row[11]) if row[11] is not None else None,
            logoUrl=str(row[12]) if row[12] is not None else None,
            branchName=str(row[13]) if row[13] is not None else None,
            city=str(row[6]),
            regionLabel=str(row[7]),
            countryCode=str(row[8]),
            physicalStoreVerified=bool(row[14]),
        )

        if status_val == "removed":
            msg = UNAVAILABLE_STATUS_MESSAGES["removed"][locale]
            return PublicListingResolveResponse(
                available=False,
                availabilityState="removed",
                unavailableMessage=msg,
                publicId=public_id,
                listingId=listing_id,
                title="Anúncio removido" if locale == "pt-BR" else "Aviso retirado",
                modelYear=int(row[10]),
                coverImageUrl=None,
                media=[],
                detail=None,
                storeInfo=store_card,
                responsibleSeller=None,
                similarStoreListings=similar_listings,
            )

        detail = mkt.get_listing_detail(listing_id)
        resp_seller = self._get_public_seller_badge(str(row[9]) if row[9] is not None else None)
        if status_val != "published":
            msg_map = UNAVAILABLE_STATUS_MESSAGES.get(
                status_val, UNAVAILABLE_STATUS_MESSAGES["paused"]
            )
            return PublicListingResolveResponse(
                available=False,
                availabilityState=status_val,
                unavailableMessage=msg_map.get(locale, msg_map["pt-BR"]),
                publicId=public_id,
                listingId=listing_id,
                title=detail.summary.title,
                modelYear=detail.summary.model_year,
                coverImageUrl=detail.summary.cover_image_url,
                media=detail.media,
                detail=detail if status_val == "reserved" else None,
                storeInfo=store_card,
                responsibleSeller=resp_seller,
                similarStoreListings=similar_listings,
            )

        return PublicListingResolveResponse(
            available=True,
            availabilityState="published",
            unavailableMessage=None,
            publicId=public_id,
            listingId=listing_id,
            title=detail.summary.title,
            modelYear=detail.summary.model_year,
            coverImageUrl=detail.summary.cover_image_url,
            media=detail.media,
            detail=detail,
            storeInfo=store_card,
            responsibleSeller=resp_seller,
            similarStoreListings=similar_listings,
        )

    # ------------------------------------------------------------------
    # 3. WhatsApp Dinâmico, Fallback e Templates Administrativos
    # ------------------------------------------------------------------

    def list_whatsapp_templates(self) -> list[WhatsAppTemplateRead]:
        rows = self.conn.execute(
            "SELECT template_key, locale, body_template, updated_at FROM platform_message_templates"
        ).fetchall()
        by_locale = {str(r[1]): r for r in rows if str(r[0]) == "whatsapp_listing_contact"}
        now = _utc_now()
        out: list[WhatsAppTemplateRead] = []
        for loc in ("pt-BR", "es-PY"):
            if loc in by_locale:
                r = by_locale[loc]
                out.append(
                    WhatsAppTemplateRead(
                        templateKey="whatsapp_listing_contact",
                        locale=cast(Literal["pt-BR", "es-PY"], loc),
                        bodyTemplate=str(r[2]),
                        updatedAt=str(r[3]),
                    )
                )
            else:
                out.append(
                    WhatsAppTemplateRead(
                        templateKey="whatsapp_listing_contact",
                        locale=cast(Literal["pt-BR", "es-PY"], loc),
                        bodyTemplate=DEFAULT_WHATSAPP_TEMPLATES[loc],
                        updatedAt=now,
                    )
                )
        return out

    def upsert_whatsapp_template(
        self, template_key: str, user_id: str, payload: WhatsAppTemplateUpsertRequest
    ) -> WhatsAppTemplateRead:
        if not self._is_platform_admin(user_id):
            raise PermissionDeniedError("Somente administradores da plataforma alteram templates.")
        now = _utc_now()

        def _save() -> None:
            self.conn.execute(
                """
                INSERT INTO platform_message_templates (
                    id, template_key, locale, body_template, updated_by_user_id, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(template_key, locale) DO UPDATE SET
                    body_template = excluded.body_template,
                    updated_by_user_id = excluded.updated_by_user_id,
                    updated_at = excluded.updated_at
                """,
                (
                    str(uuid4()),
                    template_key,
                    payload.locale,
                    payload.body_template.strip(),
                    user_id,
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=None,
                action="whatsapp_template_updated",
                resource_type="platform_message_template",
                resource_id=f"{template_key}:{payload.locale}",
            )
            self.conn.commit()

        run_with_lock_retry(_save)
        return WhatsAppTemplateRead(
            templateKey=template_key,
            locale=payload.locale,
            bodyTemplate=payload.body_template.strip(),
            updatedAt=now,
        )

    def _get_whatsapp_template_body(self, locale: Literal["pt-BR", "es-PY"]) -> str:
        row = self.conn.execute(
            """
            SELECT body_template FROM platform_message_templates
            WHERE template_key = 'whatsapp_listing_contact' AND locale = ?
            """,
            (locale,),
        ).fetchone()
        if row:
            return str(row[0])
        return DEFAULT_WHATSAPP_TEMPLATES.get(locale, DEFAULT_WHATSAPP_TEMPLATES["pt-BR"])

    def resolve_whatsapp_contact(
        self, listing_id: str, user_id: str, payload: WhatsAppContactRequest
    ) -> WhatsAppContactResponse:
        row = self.conn.execute(
            """
            SELECT l.id, l.public_id, l.title, l.status, l.organization_id, l.branch_id,
                   l.owner_user_id, l.responsible_seller_id, l.backup_seller_id,
                   v.model_year, mk.name, md.name, tr.name,
                   o.name, o.commercial_whatsapp, o.default_seller_id,
                   b.commercial_whatsapp
            FROM listings l
            JOIN vehicles v ON v.id = l.vehicle_id
            LEFT JOIN vehicle_configurations vc ON vc.id = l.configuration_id
            LEFT JOIN trims tr ON tr.id = vc.trim_id
            LEFT JOIN model_years my ON my.id = tr.model_year_id
            LEFT JOIN generations g ON g.id = my.generation_id
            LEFT JOIN vehicle_models md ON md.id = g.model_id
            LEFT JOIN makes mk ON mk.id = md.make_id
            LEFT JOIN organizations o ON o.id = l.organization_id
            LEFT JOIN branches b ON b.id = l.branch_id
            WHERE l.id = ? OR l.public_id = ?
            LIMIT 1
            """,
            (listing_id, listing_id),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        real_listing_id = str(row[0])
        if str(row[3]) not in ("published", "reserved"):
            raise BusinessRuleError("Anúncio indisponível para novos contatos.")

        public_id, _, _ = self._ensure_listing_public_qr(real_listing_id, user_id)
        org_id = str(row[4]) if row[4] is not None else None
        owner_id = str(row[6])
        resp_seller_id = str(row[7]) if row[7] is not None else None
        backup_seller_id = str(row[8]) if row[8] is not None else None
        default_seller_id = str(row[15]) if row[15] is not None else None

        chosen_phone: str | None = None
        chosen_name: str | None = None
        chosen_role: str | None = None
        fallback_level: Literal[
            "responsible_seller",
            "backup_seller",
            "store_default_seller",
            "branch_whatsapp",
            "store_whatsapp",
            "private_owner",
            "unavailable",
        ] = "unavailable"
        attributed_seller_id: str | None = None

        def _fetch_active_seller(sid: str | None) -> tuple[str, str, str] | None:
            if not sid:
                return None
            sr = self.conn.execute(
                """
                SELECT id, display_name, whatsapp_e164, phone_e164, status, availability_status
                FROM store_sellers WHERE id = ?
                """,
                (sid,),
            ).fetchone()
            if sr is None:
                return None
            if str(sr[4]) != "active" or str(sr[5]) != "available":
                return None
            phone = str(sr[2] or sr[3] or "").strip()
            if not phone:
                return None
            return str(sr[0]), str(sr[1]), phone

        if org_id:
            for lvl, candidate_sid, role_lbl in (
                ("responsible_seller", resp_seller_id, "Vendedor responsável"),
                ("backup_seller", backup_seller_id, "Vendedor substituto"),
                ("store_default_seller", default_seller_id, "Responsável comercial da loja"),
            ):
                matched_seller = _fetch_active_seller(candidate_sid)
                if matched_seller:
                    attributed_seller_id, chosen_name, chosen_phone = matched_seller
                    chosen_role = role_lbl
                    fallback_level = cast(Any, lvl)
                    break

            if not chosen_phone and row[16]:
                chosen_phone = str(row[16])
                chosen_name = str(row[13] or "Equipe Comercial")
                chosen_role = "WhatsApp da filial"
                fallback_level = "branch_whatsapp"
            if not chosen_phone and row[14]:
                chosen_phone = str(row[14])
                chosen_name = str(row[13] or "Equipe Comercial")
                chosen_role = "WhatsApp comercial da loja"
                fallback_level = "store_whatsapp"
        else:
            priv_row = self.conn.execute(
                """
                SELECT u.name, p.phone_e164
                FROM user u
                LEFT JOIN user_contact_profiles p ON p.user_id = u.id
                WHERE u.id = ?
                """,
                (owner_id,),
            ).fetchone()
            if priv_row and priv_row[1]:
                chosen_name = str(priv_row[0])
                chosen_phone = str(priv_row[1])
                chosen_role = "Anunciante particular"
                fallback_level = "private_owner"

        now = _utc_now()
        admin_alert_created = False

        if not chosen_phone:
            # Gera alerta administrativo para os gestores da loja quando nenhum contato é válido
            def _alert() -> None:
                nonlocal admin_alert_created
                if org_id:
                    mgr_rows = self.conn.execute(
                        """
                        SELECT user_id FROM memberships
                        WHERE organization_id = ? AND status = 'active'
                          AND role_id IN ('owner', 'manager', 'admin')
                        """,
                        (org_id,),
                    ).fetchall()
                    for mr in mgr_rows:
                        self.conn.execute(
                            """
                            INSERT INTO notifications (
                                id, user_id, category, title, body,
                                entity_type, entity_id, is_read, created_at
                            ) VALUES (?, ?, 'seller_unavailable_alert', ?, ?, 'listing', ?, 0, ?)
                            """,
                            (
                                str(uuid4()),
                                str(mr[0]),
                                "Anúncio sem vendedor/WhatsApp ativo",
                                (
                                    f"O anúncio {public_id} ({row[2]}) recebeu tentativa de "
                                    "contato sem vendedor disponível ou WhatsApp da loja."
                                ),
                                real_listing_id,
                                now,
                            ),
                        )
                        admin_alert_created = True
                self._write_audit(
                    actor_user_id=user_id,
                    organization_id=org_id,
                    action="whatsapp_contact_unavailable",
                    resource_type="listing",
                    resource_id=real_listing_id,
                    metadata={"source": payload.source},
                )
                self.conn.commit()

            run_with_lock_retry(_alert)
            return WhatsAppContactResponse(
                available=False,
                listingId=real_listing_id,
                publicId=public_id,
                fallbackLevel="unavailable",
                recipientDisplayName=None,
                recipientRoleLabel=None,
                sellerIdAttributed=None,
                prefilledMessage="",
                whatsappUrl=None,
                unavailableReason=(
                    "Nenhum vendedor ativo ou WhatsApp comercial configurado no momento. "
                    "A administração da loja foi alertada."
                ),
                adminAlertCreated=admin_alert_created,
                contactIntentOnly=True,
            )

        base_url = (payload.public_base_url or "https://autofacil.local").rstrip("/")
        public_url = f"{base_url}/v/{public_id}"
        tpl = self._get_whatsapp_template_body(payload.locale)
        visit_ctx = (
            QR_VISIT_CONTEXT_LINE.get(payload.locale, QR_VISIT_CONTEXT_LINE["pt-BR"])
            if payload.source == "qr_vehicle"
            else ""
        )
        make = str(row[10] or "").strip()
        model = str(row[11] or row[2]).strip()
        trim = str(row[12] or "").strip()
        msg = (
            tpl.replace("[Nome do vendedor]", chosen_name or "Consultor")
            .replace("[Marca]", make)
            .replace("[Modelo]", model)
            .replace("[Versão]", trim)
            .replace("[Ano]", str(row[9]))
            .replace("[Código]", public_id)
            .replace("[URL pública do anúncio]", public_url)
            .replace("[Contexto da visita]\n", f"{visit_ctx}\n" if visit_ctx else "")
            .replace("[Contexto da visita]", visit_ctx)
        )
        msg = "\n".join(line.rstrip() for line in msg.splitlines()).strip()

        digits = "".join(ch for ch in chosen_phone if ch.isdigit())
        wa_url = f"https://wa.me/{digits}?text={urllib.parse.quote(msg)}"

        share_link_id = None
        if payload.share_token:
            sl_row = self.conn.execute(
                "SELECT id FROM listing_share_links WHERE public_token = ? AND listing_id = ?",
                (payload.share_token, real_listing_id),
            ).fetchone()
            if sl_row:
                share_link_id = str(sl_row[0])

        def _log_intent() -> None:
            self.conn.execute(
                """
                INSERT INTO listing_events (
                    id, listing_id, organization_id, branch_id, seller_id, share_link_id,
                    actor_user_id, anonymous_session_id, visitor_fingerprint_hash,
                    event_type, source_channel, country_code, is_bot_filtered,
                    metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'whatsapp_click', ?, NULL, 0, ?, ?)
                """,
                (
                    str(uuid4()),
                    real_listing_id,
                    org_id,
                    str(row[5]) if row[5] is not None else None,
                    attributed_seller_id or resp_seller_id,
                    share_link_id,
                    user_id,
                    payload.anonymous_session_id,
                    payload.source,
                    json.dumps(
                        {
                            "fallbackLevel": fallback_level,
                            "contactIntentOnly": True,
                        },
                        ensure_ascii=False,
                    ),
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO outbox_events (
                    id, channel, recipient_user_id, payload_json, status, created_at
                ) VALUES (?, 'whatsapp_link_click', ?, ?, 'sandbox_logged', ?)
                """,
                (
                    str(uuid4()),
                    user_id,
                    json.dumps(
                        {
                            "listingId": real_listing_id,
                            "publicId": public_id,
                            "fallbackLevel": fallback_level,
                            "sellerIdAttributed": attributed_seller_id,
                            "source": payload.source,
                        }
                    ),
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="whatsapp_contact_intent_logged",
                resource_type="listing",
                resource_id=real_listing_id,
                metadata={
                    "fallbackLevel": fallback_level,
                    "sellerId": attributed_seller_id,
                    "source": payload.source,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_log_intent)
        return WhatsAppContactResponse(
            available=True,
            listingId=real_listing_id,
            publicId=public_id,
            fallbackLevel=fallback_level,
            recipientDisplayName=chosen_name,
            recipientRoleLabel=chosen_role,
            sellerIdAttributed=attributed_seller_id,
            prefilledMessage=msg,
            whatsappUrl=wa_url,
            unavailableReason=None,
            adminAlertCreated=False,
            contactIntentOnly=True,
        )

    # ------------------------------------------------------------------
    # 4. Rastreamento Anti-Bot, Deduplicação e Qualificação de Leads
    # ------------------------------------------------------------------

    def track_qr_event(
        self,
        payload: QrEventTrackRequest,
        *,
        actor_user_id: str | None = None,
        user_agent: str | None = None,
    ) -> QrEventTrackResponse:
        if not payload.listing_id and not payload.public_id:
            raise BusinessRuleError("Informe listingId ou publicId para registrar evento.")

        row = self.conn.execute(
            """
            SELECT id, organization_id, branch_id, responsible_seller_id, country_code
            FROM listings
            WHERE id = ? OR public_id = ?
            LIMIT 1
            """,
            (payload.listing_id or "", payload.public_id or ""),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")

        listing_id = str(row[0])
        org_id = str(row[1]) if row[1] is not None else None
        branch_id = str(row[2]) if row[2] is not None else None
        seller_id = str(row[3]) if row[3] is not None else None
        country_code = payload.country_code or (str(row[4]) if row[4] is not None else None)

        is_bot = bool(user_agent and BOT_USER_AGENT_RE.search(user_agent))
        if is_bot:
            return QrEventTrackResponse(
                recorded=False,
                deduplicated=False,
                botFiltered=True,
                rateLimited=False,
                eventId=None,
                sellerIdAttributed=seller_id,
            )

        share_link_id = None
        source_val = payload.source
        if payload.share_token:
            sl = self.conn.execute(
                """
                SELECT id, source, seller_id FROM listing_share_links
                WHERE public_token = ? AND listing_id = ? AND status = 'active'
                """,
                (payload.share_token, listing_id),
            ).fetchone()
            if sl:
                share_link_id = str(sl[0])
                source_val = cast(ShareSource, str(sl[1]))
                if sl[2] is not None:
                    seller_id = str(sl[2])

        now_dt = datetime.now(UTC)
        now = now_dt.isoformat().replace("+00:00", "Z")
        session_key = payload.anonymous_session_id or (
            f"user:{actor_user_id}" if actor_user_id else None
        )

        # Rate limit & Deduplicação em 60s para eventos de visualização/compartilhamento
        if session_key:
            since_1m = (now_dt - timedelta(seconds=60)).isoformat().replace("+00:00", "Z")
            burst_row = self.conn.execute(
                """
                SELECT COUNT(*) FROM listing_events
                WHERE anonymous_session_id = ? AND created_at >= ? AND is_bot_filtered = 0
                """,
                (session_key, since_1m),
            ).fetchone()
            if burst_row and int(burst_row[0]) >= 30:
                return QrEventTrackResponse(
                    recorded=False,
                    deduplicated=False,
                    botFiltered=False,
                    rateLimited=True,
                    eventId=None,
                    sellerIdAttributed=seller_id,
                )

            if payload.event_type in ("view", "compare", "favorite"):
                dup_row = self.conn.execute(
                    """
                    SELECT id FROM listing_events
                    WHERE listing_id = ? AND event_type = ? AND source_channel = ?
                      AND anonymous_session_id = ? AND created_at >= ? AND is_bot_filtered = 0
                    LIMIT 1
                    """,
                    (listing_id, payload.event_type, source_val, session_key, since_1m),
                ).fetchone()
                if dup_row is not None:
                    return QrEventTrackResponse(
                        recorded=False,
                        deduplicated=True,
                        botFiltered=False,
                        rateLimited=False,
                        eventId=str(dup_row[0]),
                        sellerIdAttributed=seller_id,
                    )

        event_id = str(uuid4())

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO listing_events (
                    id, listing_id, organization_id, branch_id, seller_id, share_link_id,
                    actor_user_id, anonymous_session_id, visitor_fingerprint_hash,
                    event_type, source_channel, country_code, is_bot_filtered,
                    metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, ?, ?)
                """,
                (
                    event_id,
                    listing_id,
                    org_id,
                    branch_id,
                    seller_id,
                    share_link_id,
                    actor_user_id,
                    session_key,
                    payload.event_type,
                    source_val,
                    country_code,
                    json.dumps(payload.metadata, ensure_ascii=False)
                    if payload.metadata
                    else None,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return QrEventTrackResponse(
            recorded=True,
            deduplicated=False,
            botFiltered=False,
            rateLimited=False,
            eventId=event_id,
            sellerIdAttributed=seller_id,
        )

    def qualify_lead(
        self, user_id: str, payload: QrLeadQualifyRequest
    ) -> QrLeadQualifyResponse:
        """Cria oportunidade comercial em crm_leads apenas sob regras explícitas de qualificação."""
        row = self.conn.execute(
            """
            SELECT l.id, l.organization_id, l.branch_id, l.owner_user_id,
                   l.vehicle_id, l.responsible_seller_id, ss.user_id, l.country_code
            FROM listings l
            LEFT JOIN store_sellers ss ON ss.id = l.responsible_seller_id
            WHERE l.id = ? OR l.public_id = ?
            LIMIT 1
            """,
            (payload.listing_id, payload.listing_id),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")

        listing_id = str(row[0])
        org_id = str(row[1]) if row[1] is not None else None
        branch_id = str(row[2]) if row[2] is not None else None
        owner_id = str(row[3])
        vehicle_id = str(row[4])
        seller_id = str(row[5]) if row[5] is not None else None
        seller_user_id = str(row[6]) if row[6] is not None else None
        country_code = str(row[7] or "BR")

        if org_id:
            # Permite qualificar se membro da loja OU usuário enviando interesse formal
            is_member = (
                self.conn.execute(
                    "SELECT 1 FROM memberships "
                    "WHERE organization_id = ? AND user_id = ? AND status = 'active'",
                    (org_id, user_id),
                ).fetchone()
                is not None
            )
            if not is_member and payload.qualification_rule == "manual_seller_qualification":
                raise PermissionDeniedError("Qualificação manual restrita à equipe da loja.")

        try:
            phone_e164 = normalize_phone_e164(payload.phone_e164, "+55")
        except ValueError as exc:
            raise BusinessRuleError(str(exc)) from exc

        now = _utc_now()
        contact_id = str(uuid4())
        lead_id = str(uuid4())

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO crm_contacts (
                    id, organization_id, owner_user_id, name, phone_e164, email,
                    city, country_code, origin_channel, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)
                """,
                (
                    contact_id,
                    org_id,
                    owner_id,
                    payload.contact_name.strip(),
                    phone_e164,
                    country_code,
                    payload.source,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO crm_leads (
                    id, organization_id, branch_id, owner_user_id, assigned_user_id,
                    seller_id, customer_user_id, source, qualification_rule, closed_at,
                    contact_id, vehicle_id, listing_id, stage, has_trade_in,
                    whatsapp_click_count, last_activity_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'qualification', 0, ?, ?, ?, ?)
                """,
                (
                    lead_id,
                    org_id,
                    branch_id,
                    owner_id,
                    seller_user_id,
                    seller_id,
                    user_id,
                    payload.source,
                    payload.qualification_rule,
                    contact_id,
                    vehicle_id,
                    listing_id,
                    1 if payload.qualification_rule == "whatsapp_intent_confirmed" else 0,
                    now,
                    now,
                    now,
                ),
            )
            if payload.notes:
                self.conn.execute(
                    """
                    INSERT INTO crm_activities (
                        id, lead_id, organization_id, actor_user_id, activity_type,
                        summary, whatsapp_payload_text, scheduled_for, completed_at, created_at
                    ) VALUES (?, ?, ?, ?, 'qualification', ?, NULL, NULL, ?, ?)
                    """,
                    (str(uuid4()), lead_id, org_id, user_id, payload.notes.strip(), now, now),
                )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return QrLeadQualifyResponse(
            leadId=lead_id,
            listingId=listing_id,
            sellerId=seller_id,
            source=payload.source,
            qualificationRule=payload.qualification_rule,
            status="qualification",
            createdAt=now,
        )

    # ------------------------------------------------------------------
    # 5. Métricas por Veículo, Vendedor e Loja (Seção 10)
    # ------------------------------------------------------------------

    def _compute_listing_metrics(self, listing_id: str) -> ListingQrMetricsRead:
        l_row = self.conn.execute(
            """
            SELECT id, public_id, title, status, vehicle_id, published_at
            FROM listings WHERE id = ?
            """,
            (listing_id,),
        ).fetchone()
        if l_row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")

        ev_rows = self.conn.execute(
            """
            SELECT event_type, source_channel, anonymous_session_id, created_at
            FROM listing_events
            WHERE listing_id = ? AND is_bot_filtered = 0
            ORDER BY created_at ASC
            """,
            (listing_id,),
        ).fetchall()

        total_views = 0
        qr_views = 0
        qr_sessions: set[str] = set()
        shared_views = 0
        shares_count = 0
        wa_clicks = 0
        favorites_ev = 0
        compares = 0
        fin_sims = 0
        first_interest_at: datetime | None = None
        by_source: dict[str, int] = {}

        for er in ev_rows:
            et = str(er[0])
            src = str(er[1] or "direct")
            sess = str(er[2]) if er[2] is not None else None
            ev_dt = _parse_iso(str(er[3]))

            if et == "view":
                total_views += 1
                by_source[src] = by_source.get(src, 0) + 1
                if src == "qr_vehicle":
                    qr_views += 1
                    if sess:
                        qr_sessions.add(sess)
                elif src in ("dealer_share", "seller_share", "whatsapp", "social", "campaign"):
                    shared_views += 1
                if first_interest_at is None and ev_dt is not None:
                    first_interest_at = ev_dt
            elif et == "share":
                shares_count += 1
            elif et == "whatsapp_click":
                wa_clicks += 1
                if first_interest_at is None and ev_dt is not None:
                    first_interest_at = ev_dt
            elif et == "favorite":
                favorites_ev += 1
            elif et == "compare":
                compares += 1
            elif et in ("financing_simulation", "financing_simulated"):
                fin_sims += 1

        fav_db = self.conn.execute(
            "SELECT COUNT(*) FROM favorites WHERE listing_id = ?", (listing_id,)
        ).fetchone()
        favorites_count = max(favorites_ev, int(fav_db[0]) if fav_db else 0)

        leads_row = self.conn.execute(
            "SELECT COUNT(*) FROM crm_leads WHERE listing_id = ?", (listing_id,)
        ).fetchone()
        qualified_leads = int(leads_row[0]) if leads_row else 0

        inv_row = self.conn.execute(
            """
            SELECT stock_entry_at, stock_exit_at, sale_at
            FROM inventory_periods
            WHERE listing_id = ? OR vehicle_id = ?
            ORDER BY stock_entry_at DESC LIMIT 1
            """,
            (listing_id, str(l_row[4])),
        ).fetchone()
        now_dt = datetime.now(UTC)
        days_in_stock: int | None = None
        if inv_row and inv_row[0]:
            entry_dt = _parse_iso(str(inv_row[0]))
            exit_dt = _parse_iso(str(inv_row[1])) or now_dt
            if entry_dt is not None:
                days_in_stock = max(0, int((exit_dt - entry_dt).total_seconds() // 86400))

        sale_row = self.conn.execute(
            """
            SELECT sale_at FROM sales_records
            WHERE listing_id = ? OR vehicle_id = ?
            ORDER BY sale_at DESC LIMIT 1
            """,
            (listing_id, str(l_row[4])),
        ).fetchone()
        sale_dt = _parse_iso(str(sale_row[0])) if sale_row else (
            _parse_iso(str(inv_row[2])) if inv_row and inv_row[2] else None
        )
        pub_dt = _parse_iso(str(l_row[5]))
        days_pub_to_sale = (
            max(0, int((sale_dt - pub_dt).total_seconds() // 86400))
            if sale_dt and pub_dt
            else None
        )
        hours_first_to_sale = (
            round(max(0.0, (sale_dt - first_interest_at).total_seconds() / 3600.0), 1)
            if sale_dt and first_interest_at and sale_dt >= first_interest_at
            else None
        )

        conv_rate = round((wa_clicks / total_views) * 100.0, 2) if total_views > 0 else 0.0

        return ListingQrMetricsRead(
            listingId=listing_id,
            publicId=str(l_row[1]) if l_row[1] is not None else None,
            title=str(l_row[2]),
            status=str(l_row[3]),
            totalViews=total_views,
            qrViews=qr_views,
            distinctQrSessions=len(qr_sessions),
            sharedLinkViews=shared_views,
            sharesCount=shares_count,
            whatsappClicks=wa_clicks,
            viewToContactRatePct=conv_rate,
            qualifiedLeadsCount=qualified_leads,
            favoritesCount=favorites_count,
            comparisonsCount=compares,
            financingSimulationsCount=fin_sims,
            daysInStock=days_in_stock,
            daysPublishToSale=days_pub_to_sale,
            hoursFirstInterestToSale=hours_first_to_sale,
            breakdownBySource=by_source,
        )

    def get_listing_metrics(self, listing_id: str, user_id: str) -> ListingQrMetricsRead:
        self._assert_listing_manage_access(listing_id, user_id)
        return self._compute_listing_metrics(listing_id)

    def _compute_seller_metrics(self, organization_id: str) -> list[SellerPerformanceMetricsRead]:
        sellers = self.conn.execute(
            """
            SELECT s.id, s.display_name, s.status, b.name
            FROM store_sellers s
            LEFT JOIN branches b ON b.id = s.branch_id
            WHERE s.organization_id = ?
            ORDER BY s.status ASC, s.display_name ASC
            """,
            (organization_id,),
        ).fetchall()

        out: list[SellerPerformanceMetricsRead] = []
        for s in sellers:
            sid = str(s[0])
            active_cnt = self.conn.execute(
                """
                SELECT COUNT(*) FROM listings
                WHERE organization_id = ? AND responsible_seller_id = ?
                  AND status IN ('published', 'reserved')
                """,
                (organization_id, sid),
            ).fetchone()

            sales_rows = self.conn.execute(
                """
                SELECT sale_price_minor, currency_code
                FROM sales_records
                WHERE organization_id = ? AND seller_id = ?
                """,
                (organization_id, sid),
            ).fetchall()
            sold_count = len(sales_rows)
            total_sales_minor = sum(int(sr[0]) for sr in sales_rows)
            avg_ticket = int(round(total_sales_minor / sold_count)) if sold_count > 0 else None
            currency = str(sales_rows[0][1]) if sales_rows else "BRL"

            # Eventos preservam `seller_id` do momento do evento (não distorcem após transferência)
            ev_stats = self.conn.execute(
                """
                SELECT
                    SUM(CASE WHEN event_type = 'view' THEN 1 ELSE 0 END),
                    SUM(
                        CASE WHEN event_type = 'view' AND source_channel = 'qr_vehicle'
                        THEN 1 ELSE 0 END
                    ),
                    SUM(CASE WHEN event_type = 'whatsapp_click' THEN 1 ELSE 0 END)
                FROM listing_events
                WHERE organization_id = ? AND seller_id = ? AND is_bot_filtered = 0
                """,
                (organization_id, sid),
            ).fetchone()
            tot_views = int(ev_stats[0] or 0) if ev_stats else 0
            qr_views = int(ev_stats[1] or 0) if ev_stats else 0
            wa_intents = int(ev_stats[2] or 0) if ev_stats else 0

            lead_stats = self.conn.execute(
                """
                SELECT
                    COUNT(*),
                    SUM(CASE WHEN stage = 'won' THEN 1 ELSE 0 END)
                FROM crm_leads
                WHERE organization_id = ? AND seller_id = ?
                """,
                (organization_id, sid),
            ).fetchone()
            assigned_leads = int(lead_stats[0] or 0) if lead_stats else 0
            converted_leads = int(lead_stats[1] or 0) if lead_stats else 0
            conv_rate = (
                round((converted_leads / assigned_leads) * 100.0, 2)
                if assigned_leads > 0
                else (round((wa_intents / tot_views) * 100.0, 2) if tot_views > 0 else 0.0)
            )

            inv_rows = self.conn.execute(
                """
                SELECT ip.stock_entry_at, ip.stock_exit_at
                FROM inventory_periods ip
                JOIN listings l ON l.id = ip.listing_id
                WHERE l.organization_id = ? AND l.responsible_seller_id = ?
                """,
                (organization_id, sid),
            ).fetchall()
            now_dt = datetime.now(UTC)
            durations: list[float] = []
            for ir in inv_rows:
                edt = _parse_iso(str(ir[0]))
                xdt = _parse_iso(str(ir[1])) or now_dt
                if edt:
                    durations.append(max(0.0, (xdt - edt).total_seconds() / 86400.0))
            avg_days = round(sum(durations) / len(durations), 1) if durations else None

            out.append(
                SellerPerformanceMetricsRead(
                    sellerId=sid,
                    displayName=str(s[1]),
                    status=cast(SellerStatus, str(s[2])),
                    branchName=str(s[3]) if s[3] is not None else None,
                    activeListingsCount=int(active_cnt[0] or 0) if active_cnt else 0,
                    soldCount=sold_count,
                    totalSalesAmountMinor=total_sales_minor,
                    averageTicketMinor=avg_ticket,
                    currencyCode=currency,
                    totalViews=tot_views,
                    qrViews=qr_views,
                    contactIntentsCount=wa_intents,
                    assignedLeadsCount=assigned_leads,
                    convertedLeadsCount=converted_leads,
                    commercialConversionRatePct=conv_rate,
                    avgDaysInStock=avg_days,
                    avgFirstResponseMinutes=None,
                )
            )
        return out

    def get_org_sellers_metrics(
        self, organization_id: str, user_id: str
    ) -> list[SellerPerformanceMetricsRead]:
        self._require_org_permission(organization_id, user_id, "sellers.view")
        return self._compute_seller_metrics(organization_id)

    def get_store_qr_dashboard(
        self, organization_id: str, user_id: str
    ) -> StoreQrMetricsDashboardResponse:
        self._require_org_permission(organization_id, user_id, "sellers.view")

        ev_rows = self.conn.execute(
            """
            SELECT listing_id, event_type, source_channel, anonymous_session_id,
                   branch_id, created_at
            FROM listing_events
            WHERE organization_id = ? AND is_bot_filtered = 0
            """,
            (organization_id,),
        ).fetchall()

        total_qr_views = 0
        total_digital_views = 0
        qr_sessions: set[str] = set()
        hourly_map: dict[int, list[int]] = {h: [0, 0] for h in range(24)}
        source_stats: dict[str, list[int]] = {}
        listing_qr: dict[str, int] = {}
        listing_digital: dict[str, int] = {}
        listing_wa: dict[str, int] = {}

        for er in ev_rows:
            lid = str(er[0])
            et = str(er[1])
            src = str(er[2] or "direct")
            sess = str(er[3]) if er[3] is not None else None
            ev_dt = _parse_iso(str(er[5]))
            bucket = source_stats.setdefault(src, [0, 0, 0])

            if et == "view":
                bucket[0] += 1
                if src == "qr_vehicle":
                    total_qr_views += 1
                    listing_qr[lid] = listing_qr.get(lid, 0) + 1
                    if sess:
                        qr_sessions.add(sess)
                    if ev_dt:
                        hourly_map[ev_dt.hour][0] += 1
                else:
                    total_digital_views += 1
                    listing_digital[lid] = listing_digital.get(lid, 0) + 1
                    if ev_dt:
                        hourly_map[ev_dt.hour][1] += 1
            elif et == "whatsapp_click":
                bucket[1] += 1
                listing_wa[lid] = listing_wa.get(lid, 0) + 1

        lead_rows = self.conn.execute(
            "SELECT source, COUNT(*) FROM crm_leads WHERE organization_id = ? GROUP BY source",
            (organization_id,),
        ).fetchall()
        for lr in lead_rows:
            src = str(lr[0] or "direct")
            bucket = source_stats.setdefault(src, [0, 0, 0])
            bucket[2] += int(lr[1])

        l_rows = self.conn.execute(
            """
            SELECT l.id, l.public_id, l.title, l.status, l.branch_id,
                   b.name, ss.display_name, l.vehicle_id
            FROM listings l
            LEFT JOIN branches b ON b.id = l.branch_id
            LEFT JOIN store_sellers ss ON ss.id = l.responsible_seller_id
            WHERE l.organization_id = ? AND l.status IN ('published', 'reserved')
            """,
            (organization_id,),
        ).fetchall()

        now_dt = datetime.now(UTC)
        listing_metric_rows: list[StoreListingMetricRow] = []
        for lr in l_rows:
            lid = str(lr[0])
            qr_v = listing_qr.get(lid, 0)
            dig_v = listing_digital.get(lid, 0)
            wa_c = listing_wa.get(lid, 0)
            tot = qr_v + dig_v
            conv = round((wa_c / tot) * 100.0, 2) if tot > 0 else 0.0

            inv = self.conn.execute(
                """
                SELECT stock_entry_at, stock_exit_at FROM inventory_periods
                WHERE listing_id = ? OR vehicle_id = ?
                ORDER BY stock_entry_at DESC LIMIT 1
                """,
                (lid, str(lr[7])),
            ).fetchone()
            days_stock: int | None = None
            if inv and inv[0]:
                edt = _parse_iso(str(inv[0]))
                xdt = _parse_iso(str(inv[1])) or now_dt
                if edt:
                    days_stock = max(0, int((xdt - edt).total_seconds() // 86400))

            listing_metric_rows.append(
                StoreListingMetricRow(
                    listingId=lid,
                    publicId=str(lr[1]) if lr[1] is not None else None,
                    title=str(lr[2]),
                    responsibleSellerName=str(lr[6]) if lr[6] is not None else None,
                    branchName=str(lr[5]) if lr[5] is not None else None,
                    qrViews=qr_v,
                    digitalViews=dig_v,
                    whatsappClicks=wa_c,
                    conversionRatePct=conv,
                    daysInStock=days_stock,
                )
            )

        most_qr = sorted(listing_metric_rows, key=lambda x: x.qr_views, reverse=True)[:5]
        least_qr = sorted(listing_metric_rows, key=lambda x: x.qr_views)[:5]
        high_interest_low_conv = [
            item
            for item in listing_metric_rows
            if (item.qr_views + item.digital_views) >= 10 and item.conversion_rate_pct < 5.0
        ][:5]
        low_interest_in_stock = [
            item
            for item in listing_metric_rows
            if (item.qr_views + item.digital_views) <= 3
            and (item.days_in_stock is None or item.days_in_stock >= 30)
        ][:5]

        # Desempenho por filial
        branches = self.conn.execute(
            "SELECT id, name FROM branches WHERE organization_id = ?",
            (organization_id,),
        ).fetchall()
        branch_perf: list[StoreBranchMetricsRead] = []
        for br in branches:
            bid = str(br[0])
            b_listings = [
                lr for lr in l_rows if lr[4] is not None and str(lr[4]) == bid
            ]
            b_qr = sum(listing_qr.get(str(lr[0]), 0) for lr in b_listings)
            b_wa = sum(listing_wa.get(str(lr[0]), 0) for lr in b_listings)
            b_sold_row = self.conn.execute(
                "SELECT COUNT(*) FROM sales_records WHERE organization_id = ? AND branch_id = ?",
                (organization_id, bid),
            ).fetchone()
            branch_perf.append(
                StoreBranchMetricsRead(
                    branchId=bid,
                    branchName=str(br[1]),
                    activeListings=len(b_listings),
                    qrViews=b_qr,
                    whatsappClicks=b_wa,
                    soldCount=int(b_sold_row[0] or 0) if b_sold_row else 0,
                )
            )

        return StoreQrMetricsDashboardResponse(
            organizationId=organization_id,
            totalQrViews=total_qr_views,
            estimatedDistinctQrSessions=len(qr_sessions),
            totalDigitalViews=total_digital_views,
            qrPhysicalDisclaimer=(
                "Estimativa baseada em sessões distintas de leitura do QR Code; "
                "não representa contagem exata de visitantes físicos pois o código pode ser "
                "fotografado ou compartilhado fora da loja."
            ),
            mostConsultedQr=most_qr,
            leastConsultedQr=least_qr,
            highInterestLowConversion=high_interest_low_conv,
            lowInterestInStock=low_interest_in_stock,
            sellerPerformance=self._compute_seller_metrics(organization_id),
            branchPerformance=branch_perf,
            hourlyQrDistribution=[
                StoreHourlyBucketRead(hourUtc=h, qrViews=vals[0], digitalViews=vals[1])
                for h, vals in sorted(hourly_map.items())
            ],
            conversionBySource=[
                StoreSourceConversionRead(
                    source=src,
                    views=vals[0],
                    whatsappClicks=vals[1],
                    qualifiedLeads=vals[2],
                    conversionRatePct=round((vals[1] / vals[0]) * 100.0, 2)
                    if vals[0] > 0
                    else 0.0,
                )
                for src, vals in sorted(source_stats.items())
            ],
            interestVsAgingSummary=sorted(
                listing_metric_rows,
                key=lambda x: (x.days_in_stock or 0),
                reverse=True,
            )[:10],
        )

    # ------------------------------------------------------------------
    # 6. Agente IA Premium de Oportunidades QR & Estoque (Seção 11)
    # ------------------------------------------------------------------

    def run_ai_commercial_opportunities_scan(
        self,
        organization_id: str,
        user_id: str,
        *,
        local_date_key: str | None = None,
    ) -> AiCommercialOpportunityScanResponse:
        self._require_org_permission(organization_id, user_id, "sellers.view")

        # Verifica direito explícito Premium (daily_ai_opportunity_scan)
        ent = self.conn.execute(
            """
            SELECT 1 FROM entitlements
            WHERE status = 'active' AND module_key = 'daily_ai_opportunity_scan'
              AND ((subject_type = 'user' AND subject_id = ?)
                OR (subject_type = 'organization' AND subject_id = ?))
            LIMIT 1
            """,
            (user_id, organization_id),
        ).fetchone()
        if ent is None:
            raise PermissionDeniedError(
                "Radar de Oportunidades Comerciais IA é exclusivo para assinaturas "
                "com direito Premium."
            )

        date_key = local_date_key or datetime.now(UTC).strftime("%Y-%m-%d")
        job_type = f"QR_COMMERCIAL_OPPORTUNITY_SCAN:{organization_id}"

        existing_run = self.conn.execute(
            """
            SELECT id, status FROM job_runs
            WHERE job_type = ? AND beneficiary_user_id = ? AND local_date_key = ?
            """,
            (job_type, user_id, date_key),
        ).fetchone()

        agent_row = self.conn.execute(
            "SELECT id FROM ai_agents WHERE code = 'commercial_qr_opportunities' LIMIT 1"
        ).fetchone()
        agent_id = str(agent_row[0]) if agent_row else "agent_commercial_qr_opportunities"
        now = _utc_now()
        if agent_row is None:
            def _seed_agent() -> None:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO ai_agents (
                        id, code, name, description, category, min_tier,
                        is_enabled, default_prompt_template, created_at, updated_at
                    ) VALUES (
                        ?, 'commercial_qr_opportunities', 'Analista de Conversão QR & Estoque',
                        'Analisa QR Codes, contatos WhatsApp, aging e carteira de vendedores.',
                        'stock', 'pro', 1, 'Analise funil QR sem executar ações.', ?, ?
                    )
                    """,
                    (agent_id, now, now),
                )
                self.conn.commit()
            run_with_lock_retry(_seed_agent)

        if existing_run and str(existing_run[1]) == "completed":
            rec_rows = self.conn.execute(
                """
                SELECT id, subject_id, recommendation_title, recommendation_body, status, created_at
                FROM ai_recommendations
                WHERE agent_id = ? AND organization_id = ?
                  AND substr(created_at, 1, 10) = ?
                ORDER BY created_at DESC
                """,
                (agent_id, organization_id, date_key),
            ).fetchall()
            return AiCommercialOpportunityScanResponse(
                organizationId=organization_id,
                idempotentReplay=True,
                dateKey=date_key,
                recommendations=[
                    AiCommercialOpportunityRead(
                        id=str(r[0]),
                        listingId=str(r[1]),
                        category="commercial_opportunity",
                        title=str(r[2]),
                        recommendationBody=str(r[3]),
                        evidenceMetrics={},
                        requiresHumanApproval=True,
                        status=str(r[4]),
                        createdAt=str(r[5]),
                    )
                    for r in rec_rows
                ],
                disclaimer=(
                    "Recomendações consultivas fundamentadas em métricas reais. "
                    "A plataforma não altera preços nem transfere vendedores automaticamente."
                ),
            )

        dashboard = self.get_store_qr_dashboard(organization_id, user_id)
        all_listings = self.conn.execute(
            """
            SELECT l.id, l.public_id, l.title, l.description,
                   (SELECT COUNT(*) FROM listing_media lm WHERE lm.listing_id = l.id)
            FROM listings l
            WHERE l.organization_id = ? AND l.status = 'published'
            """,
            (organization_id,),
        ).fetchall()

        generated: list[AiCommercialOpportunityRead] = []
        run_id = f"jrun_{uuid4().hex}"

        for lr in all_listings:
            lid = str(lr[0])
            pub_id = str(lr[1] or lid[:8])
            title = str(lr[2])
            desc = str(lr[3] or "")
            media_cnt = int(lr[4] or 0)
            m = self._compute_listing_metrics(lid)

            if m.qr_views >= 20 and m.whatsapp_clicks <= 2:
                rec_id = str(uuid4())
                generated.append(
                    AiCommercialOpportunityRead(
                        id=rec_id,
                        listingId=lid,
                        category="high_qr_low_contact",
                        title=f"Revisar preço/condições — {title} ({pub_id})",
                        recommendationBody=(
                            f"Este veículo recebeu {m.qr_views} acessos por QR Code, mas "
                            f"apresentou apenas {m.whatsapp_clicks} cliques de contato "
                            f"(taxa {m.view_to_contact_rate_pct}%). Recomenda-se revisar o preço "
                            "e as condições comerciais."
                        ),
                        evidenceMetrics={
                            "qrViews": m.qr_views,
                            "whatsappClicks": m.whatsapp_clicks,
                            "conversionRatePct": m.view_to_contact_rate_pct,
                        },
                        requiresHumanApproval=True,
                        status="pending_review",
                        createdAt=now,
                    )
                )
            elif m.days_in_stock is not None and m.days_in_stock >= 60 and m.total_views <= 5:
                rec_id = str(uuid4())
                generated.append(
                    AiCommercialOpportunityRead(
                        id=rec_id,
                        listingId=lid,
                        category="high_aging_low_demand",
                        title=f"Baixa procura e pátio elevado — {title} ({pub_id})",
                        recommendationBody=(
                            f"Este veículo permanece há {m.days_in_stock} dias em estoque e "
                            f"apresenta apenas {m.total_views} visualizações totais. Avalie ação "
                            "promocional ou redistribuição de vendedor."
                        ),
                        evidenceMetrics={
                            "daysInStock": m.days_in_stock,
                            "totalViews": m.total_views,
                        },
                        requiresHumanApproval=True,
                        status="pending_review",
                        createdAt=now,
                    )
                )
            elif media_cnt < 3 or len(desc) < 60:
                rec_id = str(uuid4())
                generated.append(
                    AiCommercialOpportunityRead(
                        id=rec_id,
                        listingId=lid,
                        category="listing_quality_opportunity",
                        title=f"Aprimorar fotos e descrição — {title} ({pub_id})",
                        recommendationBody=(
                            f"Anúncio possui {media_cnt} foto(s) e descrição curta ({len(desc)} "
                            "caracteres). Completar galeria e detalhes técnicos pode elevar "
                            "a conversão."
                        ),
                        evidenceMetrics={"mediaCount": media_cnt, "descriptionLength": len(desc)},
                        requiresHumanApproval=True,
                        status="pending_review",
                        createdAt=now,
                    )
                )

        # Análise de redistribuição entre vendedores
        if len(dashboard.seller_performance) >= 2:
            busiest = max(dashboard.seller_performance, key=lambda x: x.active_listings_count)
            lightest = min(
                (sp for sp in dashboard.seller_performance if sp.status == "active"),
                key=lambda x: x.active_listings_count,
                default=None,
            )
            if (
                lightest is not None
                and busiest.seller_id != lightest.seller_id
                and busiest.active_listings_count - lightest.active_listings_count >= 5
            ):
                generated.append(
                    AiCommercialOpportunityRead(
                        id=str(uuid4()),
                        listingId=None,
                        category="seller_rebalance",
                        title="Oportunidade de redistribuição de carteira",
                        recommendationBody=(
                            f"{busiest.display_name} concentra {busiest.active_listings_count} "
                            f"veículos ativos enquanto {lightest.display_name} possui "
                            f"{lightest.active_listings_count}. Considere equilibrar os "
                            "atendimentos."
                        ),
                        evidenceMetrics={
                            "busiestCount": busiest.active_listings_count,
                            "lightestCount": lightest.active_listings_count,
                        },
                        requiresHumanApproval=True,
                        status="pending_review",
                        createdAt=now,
                    )
                )

        def _persist() -> None:
            self.conn.execute(
                """
                INSERT INTO job_runs (
                    id, scheduled_job_id, job_type, beneficiary_user_id, local_date_key,
                    status, attempts, max_attempts, started_at, finished_at, created_at
                ) VALUES (?, NULL, ?, ?, ?, 'completed', 1, 3, ?, ?, ?)
                """,
                (run_id, job_type, user_id, date_key, now, now, now),
            )
            for rec in generated:
                self.conn.execute(
                    """
                    INSERT INTO ai_recommendations (
                        id, agent_id, user_id, organization_id, subject_type, subject_id,
                        recommendation_title, recommendation_body, requires_human_approval,
                        status, created_at
                    ) VALUES (?, ?, ?, ?, 'listing', ?, ?, ?, 1, 'pending_review', ?)
                    """,
                    (
                        rec.id,
                        agent_id,
                        user_id,
                        organization_id,
                        rec.listing_id or organization_id,
                        rec.title,
                        rec.recommendation_body,
                        now,
                    ),
                )
            self.conn.execute(
                """
                INSERT INTO ai_execution_logs (
                    id, agent_id, user_id, organization_id, date_key,
                    input_sanitized, output_summary, quota_used_after, quota_limit,
                    requires_human_approval, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 10, 1, 'completed', ?)
                """,
                (
                    str(uuid4()),
                    agent_id,
                    user_id,
                    organization_id,
                    date_key,
                    f"scan:{organization_id}:{date_key}",
                    f"generated={len(generated)}",
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_persist)
        return AiCommercialOpportunityScanResponse(
            organizationId=organization_id,
            idempotentReplay=False,
            dateKey=date_key,
            recommendations=generated,
            disclaimer=(
                "Recomendações consultivas fundamentadas em métricas reais. "
                "A plataforma não altera preços nem transfere vendedores automaticamente."
            ),
        )
