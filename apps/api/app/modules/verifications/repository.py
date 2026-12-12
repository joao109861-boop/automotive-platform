"""Repositório SQL parametrizado de verificações pessoais, selos, troca e eventos (Marco 1)."""

from __future__ import annotations

import hashlib
import json
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.identity.repository import (
    BusinessRuleError,
    IdentityRepository,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.verifications.schemas import (
    ALLOWED_PERSONAL_DOC_KINDS,
    AdminVerificationReviewRequest,
    ContactProfileRead,
    ContactProfileUpsertRequest,
    CurrencyCode,
    ListingAnalyticsSummaryRead,
    ListingEventCreateRequest,
    ListingEventRead,
    OtpConfirmPayload,
    OtpRequestPayload,
    PendingIdentityVerificationItem,
    PersonalIdentitySubmitRequest,
    TradeInCreateRequest,
    TradeInRead,
    VerificationBadgeRead,
    VerificationRecordRead,
    VerificationsSummaryResponse,
)


def _utc_now_dt() -> datetime:
    return datetime.now(UTC)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _resolve_canonical_profile(conn: Any, user_id: str) -> str:
    rows = conn.execute(
        "SELECT profile_type FROM profiles WHERE user_id = ? AND status = 'active'",
        (user_id,),
    ).fetchall()
    types = {str(r[0]) for r in rows}
    if "admin" in types:
        return "PLATFORM_ADMIN"
    if "dealer" in types:
        return "PHYSICAL_DEALER"
    if "independent_pro" in types:
        return "VIRTUAL_DEALER"
    if types.intersection({"workshop", "parts_supplier", "insurance_broker"}):
        return "PARTNER"
    return "INDIVIDUAL"


class VerificationsRepository:
    """Gerencia contatos, OTP sandbox, identidade pessoal, troca e eventos analíticos."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _write_audit(
        self,
        *,
        actor_user_id: str | None,
        action: str,
        resource_type: str,
        resource_id: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        now = _iso(_utc_now_dt())
        self.conn.execute(
            """
            INSERT INTO audit_logs (
                id, actor_user_id, organization_id, action,
                resource_type, resource_id, metadata_json, created_at
            ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid4()),
                actor_user_id,
                action,
                resource_type,
                resource_id,
                json.dumps(metadata, ensure_ascii=False) if metadata else None,
                now,
            ),
        )

    def ensure_contact_profile(self, user_id: str) -> ContactProfileRead:
        canonical = _resolve_canonical_profile(self.conn, user_id)
        row = self.conn.execute(
            """
            SELECT user_id, phone_e164, city, country_code, email_confirmed_at,
                   phone_confirmed_at, canonical_profile_code
            FROM user_contact_profiles WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
        if row is not None:
            if str(row[6]) != canonical:
                now = _iso(_utc_now_dt())

                def _upd_canonical() -> None:
                    self.conn.execute(
                        "UPDATE user_contact_profiles "
                        "SET canonical_profile_code = ?, updated_at = ? "
                        "WHERE user_id = ?",
                        (canonical, now, user_id),
                    )
                    self.conn.commit()

                run_with_lock_retry(_upd_canonical)
            return ContactProfileRead(
                userId=str(row[0]),
                phoneE164=str(row[1]) if row[1] is not None else None,
                city=str(row[2]) if row[2] is not None else None,
                countryCode=str(row[3]),
                emailConfirmedAt=str(row[4]) if row[4] is not None else None,
                phoneConfirmedAt=str(row[5]) if row[5] is not None else None,
                canonicalProfileCode=canonical,
            )

        now = _iso(_utc_now_dt())

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT OR IGNORE INTO user_contact_profiles (
                    user_id, phone_e164, city, country_code,
                    email_confirmed_at, phone_confirmed_at, canonical_profile_code,
                    created_at, updated_at
                ) VALUES (?, NULL, NULL, 'BR', NULL, NULL, ?, ?, ?)
                """,
                (user_id, canonical, now, now),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return ContactProfileRead(
            userId=user_id,
            phoneE164=None,
            city=None,
            countryCode="BR",
            emailConfirmedAt=None,
            phoneConfirmedAt=None,
            canonicalProfileCode=canonical,
        )

    def upsert_contact_profile(
        self, user_id: str, payload: ContactProfileUpsertRequest
    ) -> ContactProfileRead:
        existing = self.ensure_contact_profile(user_id)
        now = _iso(_utc_now_dt())
        next_phone = (
            payload.phone_e164.strip()
            if payload.phone_e164 is not None and payload.phone_e164.strip()
            else existing.phone_e164
        )
        next_city = (
            payload.city.strip()
            if payload.city is not None and payload.city.strip()
            else existing.city
        )
        canonical = _resolve_canonical_profile(self.conn, user_id)

        def _save() -> None:
            self.conn.execute(
                """
                UPDATE user_contact_profiles
                SET phone_e164 = ?, city = ?, country_code = ?,
                    canonical_profile_code = ?, updated_at = ?
                WHERE user_id = ?
                """,
                (next_phone, next_city, payload.country_code, canonical, now, user_id),
            )
            self.conn.commit()

        run_with_lock_retry(_save)
        return self.ensure_contact_profile(user_id)

    def has_active_badge(self, user_id: str, badge_code: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM verification_badges
            WHERE subject_type = 'user' AND subject_id = ? AND badge_code = ? AND status = 'active'
            """,
            (user_id, badge_code),
        ).fetchone()
        return row is not None

    def get_summary(
        self, user_id: str, *, notifications_test_mode: bool
    ) -> VerificationsSummaryResponse:
        contact = self.ensure_contact_profile(user_id)
        ver_rows = self.conn.execute(
            """
            SELECT id, channel_or_kind, target_value, status, sandbox_code_preview,
                   review_reason, expires_at, verified_at, created_at
            FROM user_verifications
            WHERE user_id = ?
            ORDER BY created_at DESC LIMIT 20
            """,
            (user_id,),
        ).fetchall()
        badge_rows = self.conn.execute(
            """
            SELECT id, subject_type, subject_id, badge_code, status, granted_at
            FROM verification_badges
            WHERE subject_type = 'user' AND subject_id = ? AND status = 'active'
            ORDER BY granted_at ASC
            """,
            (user_id,),
        ).fetchall()
        badges = [
            VerificationBadgeRead(
                id=str(b[0]),
                subjectType=str(b[1]),
                subjectId=str(b[2]),
                badgeCode=str(b[3]),
                status=str(b[4]),
                grantedAt=str(b[5]),
            )
            for b in badge_rows
        ]
        can_offer = any(b.badge_code == "identity_verified" for b in badges)
        return VerificationsSummaryResponse(
            contact=contact,
            verifications=[
                VerificationRecordRead(
                    id=str(v[0]),
                    channelOrKind=str(v[1]),
                    targetValue=str(v[2]) if v[2] is not None else None,
                    status=str(v[3]),
                    sandboxCodePreview=(
                        str(v[4]) if (notifications_test_mode and v[4] is not None) else None
                    ),
                    reviewReason=str(v[5]) if v[5] is not None else None,
                    expiresAt=str(v[6]) if v[6] is not None else None,
                    verifiedAt=str(v[7]) if v[7] is not None else None,
                    createdAt=str(v[8]),
                )
                for v in ver_rows
            ],
            badges=badges,
            canSubmitFormalOffer=can_offer,
            businessDocVerificationRemoved=True,
        )

    def request_otp(
        self,
        user_id: str,
        user_email: str,
        payload: OtpRequestPayload,
        *,
        notifications_test_mode: bool,
    ) -> VerificationRecordRead:
        contact = self.ensure_contact_profile(user_id)
        target = payload.target_value.strip() if payload.target_value else None
        if payload.channel == "email_otp":
            target = target or user_email
        else:
            target = target or contact.phone_e164
            if not target:
                raise BusinessRuleError(
                    "Informe um número de telefone antes de solicitar o código de confirmação."
                )

        raw_code = f"{secrets.randbelow(900000) + 100000}"
        code_hash = _sha256_hex(raw_code)
        verif_id = str(uuid4())
        now_dt = _utc_now_dt()
        now = _iso(now_dt)
        expires = _iso(now_dt + timedelta(minutes=15))
        preview = raw_code if notifications_test_mode else None

        def _ins() -> None:
            if payload.channel == "phone_otp" and target and target != contact.phone_e164:
                self.conn.execute(
                    "UPDATE user_contact_profiles SET phone_e164 = ?, updated_at = ? "
                    "WHERE user_id = ?",
                    (target, now, user_id),
                )
            self.conn.execute(
                """
                INSERT INTO user_verifications (
                    id, user_id, channel_or_kind, target_value, code_hash,
                    sandbox_code_preview, status, expires_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
                """,
                (
                    verif_id,
                    user_id,
                    payload.channel,
                    target,
                    code_hash,
                    preview,
                    expires,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO outbox_events (
                    id, channel, recipient_user_id, payload_json, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    payload.channel,
                    user_id,
                    json.dumps(
                        {"verificationId": verif_id, "target": target, "sandbox": True}
                    ),
                    "sandbox_logged" if notifications_test_mode else "queued",
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return VerificationRecordRead(
            id=verif_id,
            channelOrKind=payload.channel,
            targetValue=target,
            status="pending",
            sandboxCodePreview=preview,
            expiresAt=expires,
            verifiedAt=None,
            createdAt=now,
        )

    def confirm_otp(self, user_id: str, payload: OtpConfirmPayload) -> VerificationRecordRead:
        row = self.conn.execute(
            """
            SELECT id, user_id, channel_or_kind, target_value, code_hash, status,
                   expires_at, created_at
            FROM user_verifications WHERE id = ?
            """,
            (payload.verification_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Solicitação de verificação não encontrada.")
        if str(row[1]) != user_id:
            raise PermissionDeniedError("Verificação pertence a outro usuário.")
        channel = str(row[2])
        if channel not in ("email_otp", "phone_otp"):
            raise BusinessRuleError("Canal inválido para confirmação por código OTP.")
        if str(row[5]) == "approved":
            return VerificationRecordRead(
                id=str(row[0]),
                channelOrKind=channel,
                targetValue=str(row[3]) if row[3] is not None else None,
                status="approved",
                expiresAt=str(row[6]) if row[6] is not None else None,
                verifiedAt=str(row[7]),
                createdAt=str(row[7]),
            )

        now_dt = _utc_now_dt()
        now = _iso(now_dt)
        if row[6] is not None and str(row[6]) < now:
            raise BusinessRuleError("Código expirado; solicite um novo código.")
        if _sha256_hex(payload.code.strip()) != str(row[4] or ""):
            raise BusinessRuleError("Código de confirmação inválido.")

        badge_code = "email_confirmed" if channel == "email_otp" else "phone_confirmed"

        def _confirm() -> None:
            self.conn.execute(
                """
                UPDATE user_verifications
                SET status = 'approved', verified_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (now, now, payload.verification_id),
            )
            if channel == "email_otp":
                self.conn.execute(
                    "UPDATE user_contact_profiles SET email_confirmed_at = ?, updated_at = ? "
                    "WHERE user_id = ?",
                    (now, now, user_id),
                )
            else:
                self.conn.execute(
                    "UPDATE user_contact_profiles SET phone_confirmed_at = ?, updated_at = ? "
                    "WHERE user_id = ?",
                    (now, now, user_id),
                )
            self.conn.execute(
                """
                INSERT INTO verification_badges (
                    id, subject_type, subject_id, badge_code, status,
                    granted_by_user_id, reason, granted_at, revoked_at
                ) VALUES (?, 'user', ?, ?, 'active', ?, 'otp_confirmed', ?, NULL)
                ON CONFLICT(subject_type, subject_id, badge_code)
                DO UPDATE SET status = 'active', granted_at = excluded.granted_at,
                              revoked_at = NULL
                """,
                (str(uuid4()), user_id, badge_code, user_id, now),
            )
            self._write_audit(
                actor_user_id=user_id,
                action="contact_otp_confirmed",
                resource_type="user_verification",
                resource_id=payload.verification_id,
                metadata={"channel": channel, "badge": badge_code},
            )
            self.conn.commit()

        run_with_lock_retry(_confirm)
        return VerificationRecordRead(
            id=str(row[0]),
            channelOrKind=channel,
            targetValue=str(row[3]) if row[3] is not None else None,
            status="approved",
            expiresAt=str(row[6]) if row[6] is not None else None,
            verifiedAt=now,
            createdAt=str(row[7]),
        )

    def submit_personal_identity(
        self, user_id: str, payload: PersonalIdentitySubmitRequest
    ) -> VerificationRecordRead:
        if payload.document_kind not in ALLOWED_PERSONAL_DOC_KINDS:
            raise BusinessRuleError(
                "Somente documentos pessoais autorizados são aceitos "
                "(não existe verificação documental empresarial)."
            )

        verif_id = str(uuid4())
        doc_id = str(uuid4())
        now = _iso(_utc_now_dt())
        masked = payload.document_number_masked.strip()

        def _submit() -> None:
            self.conn.execute(
                """
                INSERT INTO user_verifications (
                    id, user_id, channel_or_kind, target_value,
                    status, created_at, updated_at
                ) VALUES (?, ?, 'personal_identity', ?, 'in_review', ?, ?)
                """,
                (verif_id, user_id, masked, now, now),
            )
            self.conn.execute(
                """
                INSERT INTO verification_documents (
                    id, verification_id, user_id, document_kind,
                    storage_key, mime_type, sha256_hex, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'uploaded', ?)
                """,
                (
                    doc_id,
                    verif_id,
                    user_id,
                    payload.document_kind,
                    payload.storage_key.strip(),
                    payload.mime_type.strip(),
                    payload.sha256_hex.strip(),
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                action="personal_identity_submitted",
                resource_type="user_verification",
                resource_id=verif_id,
                metadata={"documentKind": payload.document_kind},
            )
            self.conn.commit()

        run_with_lock_retry(_submit)
        return VerificationRecordRead(
            id=verif_id,
            channelOrKind="personal_identity",
            targetValue=masked,
            status="in_review",
            createdAt=now,
        )

    def list_pending_identity_verifications(
        self, admin_user_id: str
    ) -> list[PendingIdentityVerificationItem]:
        IdentityRepository(self.conn)._require_admin(admin_user_id)
        rows = self.conn.execute(
            """
            SELECT v.id, v.user_id, u.name, u.email, v.target_value, v.status, v.created_at
            FROM user_verifications v
            JOIN user u ON u.id = v.user_id
            WHERE v.channel_or_kind = 'personal_identity' AND v.status = 'in_review'
            ORDER BY v.created_at ASC
            """
        ).fetchall()
        return [
            PendingIdentityVerificationItem(
                id=str(r[0]),
                userId=str(r[1]),
                userName=str(r[2]),
                userEmail=str(r[3]),
                targetValue=str(r[4]) if r[4] is not None else None,
                status=str(r[5]),
                createdAt=str(r[6]),
            )
            for r in rows
        ]

    def admin_review_identity(
        self,
        admin_user_id: str,
        verification_id: str,
        payload: AdminVerificationReviewRequest,
    ) -> VerificationRecordRead:
        IdentityRepository(self.conn)._require_admin(admin_user_id)
        row = self.conn.execute(
            """
            SELECT id, user_id, channel_or_kind, target_value, created_at
            FROM user_verifications WHERE id = ?
            """,
            (verification_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Solicitação de identidade não encontrada.")
        if str(row[2]) != "personal_identity":
            raise BusinessRuleError("Revisão administrativa aplica-se apenas a identidade pessoal.")

        target_user_id = str(row[1])
        now = _iso(_utc_now_dt())

        def _review() -> None:
            self.conn.execute(
                """
                UPDATE user_verifications
                SET status = ?, reviewer_user_id = ?, review_reason = ?,
                    verified_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.decision,
                    admin_user_id,
                    payload.reason.strip() if payload.reason else None,
                    now if payload.decision == "approved" else None,
                    now,
                    verification_id,
                ),
            )
            self.conn.execute(
                "UPDATE verification_documents SET status = ? WHERE verification_id = ?",
                ("approved" if payload.decision == "approved" else "rejected", verification_id),
            )
            if payload.decision == "approved":
                self.conn.execute(
                    """
                    INSERT INTO verification_badges (
                        id, subject_type, subject_id, badge_code, status,
                        granted_by_user_id, reason, granted_at, revoked_at
                    ) VALUES (?, 'user', ?, 'identity_verified', 'active', ?, ?, ?, NULL)
                    ON CONFLICT(subject_type, subject_id, badge_code)
                    DO UPDATE SET status = 'active',
                                  granted_by_user_id = excluded.granted_by_user_id,
                                  reason = excluded.reason, granted_at = excluded.granted_at,
                                  revoked_at = NULL
                    """,
                    (
                        str(uuid4()),
                        target_user_id,
                        admin_user_id,
                        payload.reason or "identity_approved",
                        now,
                    ),
                )
            else:
                self.conn.execute(
                    """
                    UPDATE verification_badges
                    SET status = 'revoked', revoked_at = ?, reason = ?
                    WHERE subject_type = 'user' AND subject_id = ?
                      AND badge_code = 'identity_verified'
                    """,
                    (now, payload.reason or payload.decision, target_user_id),
                )
            self._write_audit(
                actor_user_id=admin_user_id,
                action=f"personal_identity_{payload.decision}",
                resource_type="user_verification",
                resource_id=verification_id,
                metadata={"targetUserId": target_user_id},
            )
            self.conn.commit()

        run_with_lock_retry(_review)
        return VerificationRecordRead(
            id=str(row[0]),
            channelOrKind="personal_identity",
            targetValue=str(row[3]) if row[3] is not None else None,
            status=payload.decision,
            reviewReason=payload.reason,
            verifiedAt=now if payload.decision == "approved" else None,
            createdAt=str(row[4]),
        )

    def list_trade_ins(self, user_id: str) -> list[TradeInRead]:
        rows = self.conn.execute(
            """
            SELECT id, user_id, vehicle_id, title, make_model_summary, model_year,
                   odometer_km, condition_notes, estimated_value_minor, currency_code,
                   photo_urls_json, status, created_at
            FROM vehicle_trade_ins
            WHERE user_id = ? AND status = 'active'
            ORDER BY created_at DESC
            """,
            (user_id,),
        ).fetchall()
        return [
            TradeInRead(
                id=str(r[0]),
                userId=str(r[1]),
                vehicleId=str(r[2]) if r[2] is not None else None,
                title=str(r[3]),
                makeModelSummary=str(r[4]),
                modelYear=int(r[5]),
                odometerKm=int(r[6]) if r[6] is not None else None,
                conditionNotes=str(r[7]),
                estimatedValueMinor=int(r[8]) if r[8] is not None else None,
                currencyCode=cast(CurrencyCode, str(r[9])),
                photoUrls=[str(u) for u in json.loads(str(r[10] or "[]"))],
                status=str(r[11]),
                consumesPublicListingQuota=False,
                createdAt=str(r[12]),
            )
            for r in rows
        ]

    def create_trade_in(self, user_id: str, payload: TradeInCreateRequest) -> TradeInRead:
        if payload.vehicle_id:
            veh_row = self.conn.execute(
                "SELECT owner_user_id FROM vehicles WHERE id = ?",
                (payload.vehicle_id,),
            ).fetchone()
            if veh_row is None:
                raise ResourceNotFoundError("Veículo físico vinculado não encontrado.")
            if str(veh_row[0]) != user_id:
                raise PermissionDeniedError("Veículo físico pertence a outro usuário.")

        ti_id = str(uuid4())
        now = _iso(_utc_now_dt())
        photos_json = json.dumps(payload.photo_urls, ensure_ascii=False)

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO vehicle_trade_ins (
                    id, user_id, vehicle_id, title, make_model_summary, model_year,
                    odometer_km, condition_notes, estimated_value_minor, currency_code,
                    photo_urls_json, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
                """,
                (
                    ti_id,
                    user_id,
                    payload.vehicle_id,
                    payload.title.strip(),
                    payload.make_model_summary.strip(),
                    payload.model_year,
                    payload.odometer_km,
                    payload.condition_notes.strip(),
                    payload.estimated_value_minor,
                    payload.currency_code,
                    photos_json,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return TradeInRead(
            id=ti_id,
            userId=user_id,
            vehicleId=payload.vehicle_id,
            title=payload.title.strip(),
            makeModelSummary=payload.make_model_summary.strip(),
            modelYear=payload.model_year,
            odometerKm=payload.odometer_km,
            conditionNotes=payload.condition_notes.strip(),
            estimatedValueMinor=payload.estimated_value_minor,
            currencyCode=payload.currency_code,
            photoUrls=payload.photo_urls,
            status="active",
            consumesPublicListingQuota=False,
            createdAt=now,
        )

    def delete_trade_in(self, user_id: str, trade_in_id: str) -> None:
        row = self.conn.execute(
            "SELECT user_id FROM vehicle_trade_ins WHERE id = ?",
            (trade_in_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Veículo de troca não encontrado.")
        if str(row[0]) != user_id:
            raise PermissionDeniedError("Veículo de troca pertence a outro usuário.")
        now = _iso(_utc_now_dt())

        def _arch() -> None:
            self.conn.execute(
                "UPDATE vehicle_trade_ins SET status = 'archived', updated_at = ? WHERE id = ?",
                (now, trade_in_id),
            )
            self.conn.commit()

        run_with_lock_retry(_arch)

    def record_listing_event(
        self,
        payload: ListingEventCreateRequest,
        *,
        actor_user_id: str | None,
    ) -> ListingEventRead:
        listing_row = self.conn.execute(
            "SELECT country_code FROM listings WHERE id = ?",
            (payload.listing_id,),
        ).fetchone()
        if listing_row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")

        now = _iso(_utc_now_dt())
        fp_hash = _sha256_hex(payload.visitor_fingerprint) if payload.visitor_fingerprint else None
        event_id = str(uuid4())
        meta_json = json.dumps(payload.metadata, ensure_ascii=False) if payload.metadata else None

        # Deduplicação simples em janela curta para eventos 'view' do mesmo ator/fingerprint
        if payload.event_type == "view" and (actor_user_id or fp_hash):
            cutoff = _iso(_utc_now_dt() - timedelta(minutes=10))
            if actor_user_id:
                dup = self.conn.execute(
                    """
                    SELECT id, created_at FROM listing_events
                    WHERE listing_id = ? AND event_type = 'view' AND actor_user_id = ?
                      AND created_at >= ?
                    LIMIT 1
                    """,
                    (payload.listing_id, actor_user_id, cutoff),
                ).fetchone()
            else:
                dup = self.conn.execute(
                    """
                    SELECT id, created_at FROM listing_events
                    WHERE listing_id = ? AND event_type = 'view' AND visitor_fingerprint_hash = ?
                      AND created_at >= ?
                    LIMIT 1
                    """,
                    (payload.listing_id, fp_hash, cutoff),
                ).fetchone()
            if dup is not None:
                return ListingEventRead(
                    id=str(dup[0]),
                    listingId=payload.listing_id,
                    eventType=payload.event_type,
                    recorded=False,
                    createdAt=str(dup[1]),
                )

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO listing_events (
                    id, listing_id, actor_user_id, visitor_fingerprint_hash,
                    event_type, source_channel, country_code, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    event_id,
                    payload.listing_id,
                    actor_user_id,
                    fp_hash,
                    payload.event_type,
                    payload.source_channel,
                    str(listing_row[0]) if listing_row[0] is not None else None,
                    meta_json,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return ListingEventRead(
            id=event_id,
            listingId=payload.listing_id,
            eventType=payload.event_type,
            recorded=True,
            createdAt=now,
        )

    def get_listing_analytics_summary(
        self, listing_id: str, user_id: str
    ) -> ListingAnalyticsSummaryRead:
        row = self.conn.execute(
            "SELECT owner_user_id, organization_id FROM listings WHERE id = ?",
            (listing_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        owner_id = str(row[0])
        org_id = str(row[1]) if row[1] is not None else None
        if owner_id != user_id:
            is_member = False
            if org_id:
                mem = self.conn.execute(
                    "SELECT 1 FROM memberships WHERE organization_id = ? AND user_id = ? "
                    "AND status = 'active'",
                    (org_id, user_id),
                ).fetchone()
                is_member = mem is not None
            if not is_member:
                raise PermissionDeniedError("Somente o proprietário acessa métricas do anúncio.")

        counts_rows = self.conn.execute(
            """
            SELECT event_type, COUNT(*) FROM listing_events
            WHERE listing_id = ?
            GROUP BY event_type
            """,
            (listing_id,),
        ).fetchall()
        counts = {str(r[0]): int(r[1]) for r in counts_rows}
        return ListingAnalyticsSummaryRead(
            listingId=listing_id,
            countsByType=counts,
            totalEvents=sum(counts.values()),
        )

    def record_search_event(
        self,
        *,
        actor_user_id: str | None,
        query_text: str | None,
        filters: dict[str, Any],
        results_count: int,
        search_mode: str,
        country_code: str | None,
    ) -> None:
        now = _iso(_utc_now_dt())
        event_id = str(uuid4())
        filters_json = json.dumps(filters, ensure_ascii=False)

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO search_events (
                    id, actor_user_id, visitor_fingerprint_hash, query_text,
                    filters_json, results_count, is_zero_results,
                    search_mode, country_code, created_at
                ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    event_id,
                    actor_user_id,
                    query_text.strip() if query_text else None,
                    filters_json,
                    results_count,
                    1 if results_count == 0 else 0,
                    search_mode,
                    country_code,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
