"""Repositório parametrizado para Comercialização, Pagamentos Sandbox, Ofertas, Permutas e Chat."""

from __future__ import annotations

import json
import math
import urllib.parse
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.autostudio.repository import AutoStudioRepository
from app.modules.commercial.constants import (
    SANDBOX_CREDIT_TOPUPS,
    SANDBOX_MODULES,
    SANDBOX_PACKAGE_PRICES,
    SANDBOX_PLANS,
    SANDBOX_PRICING_NOTICE,
    sign_sandbox_webhook,
    verify_sandbox_webhook_signature,
)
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
    DealerReviewPublicRead,
    DealerStorefrontRead,
    ExchangePreferenceRead,
    ExchangePreferenceUpsertRequest,
    ExchangeProposalCreateRequest,
    ExchangeProposalRead,
    ExchangeProposalStatus,
    ExchangeProposalStatusUpdateRequest,
    MessageCreateRequest,
    MessageRead,
    NotificationRead,
    OfferBuyerRead,
    OfferCreateRequest,
    OfferMetricsRead,
    OfferSellerListResponse,
    OfferSellerRead,
    OfferStatus,
    OfferStatusUpdateRequest,
    PrivateOfferThresholdRead,
    PrivateOfferThresholdUpdateRequest,
    ProSellerContactsRead,
    ProSellerPublicRead,
    PublicationOrderRead,
    SandboxCheckoutRequest,
    SandboxCheckoutResponse,
    SandboxModuleRead,
    SandboxPackagePricingRead,
    SandboxPlanRead,
    SandboxTopupRead,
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
from app.modules.marketplace.repository import MarketplaceRepository
from app.modules.marketplace.schemas import CountryCode, CurrencyCode


class WebhookSignatureError(Exception):
    """Lançada quando assinatura HMAC do webhook sandbox está ausente ou inválida."""


def _utc_now_dt() -> datetime:
    return datetime.now(UTC)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _utc_now() -> str:
    return _iso(_utc_now_dt())


NEGOTIATION_NOTICE = (
    "Mesa de Negócios: aceita apenas envio e recebimento simples de ofertas "
    "(sem contraproposta estruturada, leilão ou aceite automático). "
    "Pagamento da negociação ocorre fora da plataforma."
)


class CommercialRepository:
    """Orquestra planos/assinaturas sandbox, ordens, ofertas, permutas B2B, chat e vitrines."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def ensure_seeded(self) -> None:
        MarketplaceRepository(self.conn).ensure_packages_seeded()
        plan_count = self.conn.execute("SELECT COUNT(*) FROM plans").fetchone()
        mod_count = self.conn.execute("SELECT COUNT(*) FROM modules").fetchone()
        if (
            plan_count
            and int(plan_count[0]) >= len(SANDBOX_PLANS)
            and mod_count
            and int(mod_count[0]) >= len(SANDBOX_MODULES)
        ):
            return

        now = _utc_now()

        def _seed() -> None:
            for mod in SANDBOX_MODULES:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO modules (key, name, description, is_active)
                    VALUES (?, ?, ?, 1)
                    """,
                    (mod["key"], mod["name"], mod["description"]),
                )
            for plan in SANDBOX_PLANS:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO plans (
                        code, name, target_profile_type, billing_cycle, amount_minor,
                        currency_code, unlimited_listings, ai_credits_monthly_allowance,
                        pricing_status, is_sandbox, is_active, created_at
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, 'sandbox_pending_commercial_approval', 1, 1, ?
                    )
                    """,
                    (
                        plan["code"],
                        plan["name"],
                        plan["target_profile_type"],
                        plan["billing_cycle"],
                        plan["amount_minor"],
                        plan["currency_code"],
                        1 if plan["unlimited_listings"] else 0,
                        plan["ai_credits_monthly_allowance"],
                        now,
                    ),
                )
                for module_key in plan["modules"]:
                    self.conn.execute(
                        """
                        INSERT OR IGNORE INTO plan_modules (plan_code, module_key)
                        VALUES (?, ?)
                        """,
                        (plan["code"], module_key),
                    )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def _write_audit(
        self,
        *,
        actor_user_id: str | None,
        organization_id: str | None,
        action: str,
        resource_type: str,
        resource_id: str,
        metadata: dict[str, Any],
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
                json.dumps(metadata),
                _utc_now(),
            ),
        )

    def _create_notification(
        self,
        *,
        user_id: str,
        category: str,
        title: str,
        body: str,
        entity_type: str,
        entity_id: str,
        channel: str = "email_sandbox",
        outbox_payload: dict[str, Any] | None = None,
    ) -> None:
        now = _utc_now()
        self.conn.execute(
            """
            INSERT INTO notifications (
                id, user_id, category, title, body, entity_type, entity_id, is_read, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (str(uuid4()), user_id, category, title, body, entity_type, entity_id, now),
        )
        self.conn.execute(
            """
            INSERT INTO outbox_events (
                id, channel, recipient_user_id, payload_json, status, created_at
            ) VALUES (?, ?, ?, ?, 'sandbox_logged', ?)
            """,
            (
                str(uuid4()),
                channel,
                user_id,
                json.dumps(outbox_payload or {"title": title, "entityId": entity_id}),
                now,
            ),
        )

    def _has_org_membership(self, organization_id: str, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM memberships
            WHERE organization_id = ? AND user_id = ? AND status = 'active'
            """,
            (organization_id, user_id),
        ).fetchone()
        return row is not None

    def _get_user_active_dealer_org_id(self, user_id: str) -> str | None:
        row = self.conn.execute(
            """
            SELECT o.id
            FROM memberships m
            JOIN organizations o ON o.id = m.organization_id
            WHERE m.user_id = ? AND m.status = 'active' AND o.org_type = 'dealer'
            ORDER BY m.created_at ASC LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return str(row[0]) if row else None

    def _assert_listing_owner_or_org(
        self, listing_id: str, user_id: str
    ) -> tuple[str, str | None, str, int, str]:
        row = self.conn.execute(
            """
            SELECT l.owner_user_id, l.organization_id, l.title, p.amount_minor, p.currency_code
            FROM listings l
            JOIN listing_prices p ON p.listing_id = l.id AND p.is_current = 1
            WHERE l.id = ?
            """,
            (listing_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        owner_id = str(row[0])
        org_id = str(row[1]) if row[1] is not None else None
        if owner_id != user_id and not (org_id and self._has_org_membership(org_id, user_id)):
            raise PermissionDeniedError("Acesso negado: recurso pertence a outro anunciante.")
        return owner_id, org_id, str(row[2]), int(row[3]), str(row[4])

    def list_catalog(self, *, payments_test_mode: bool) -> CommercialCatalogRead:
        self.ensure_seeded()
        mod_rows = self.conn.execute(
            "SELECT key, name, description FROM modules WHERE is_active = 1 ORDER BY key ASC"
        ).fetchall()
        plan_rows = self.conn.execute(
            """
            SELECT code, name, target_profile_type, billing_cycle, amount_minor,
                   currency_code, unlimited_listings, ai_credits_monthly_allowance,
                   pricing_status, is_sandbox
            FROM plans WHERE is_active = 1 ORDER BY amount_minor ASC
            """
        ).fetchall()
        pm_rows = self.conn.execute("SELECT plan_code, module_key FROM plan_modules").fetchall()
        modules_by_plan: dict[str, list[str]] = {}
        for pm in pm_rows:
            modules_by_plan.setdefault(str(pm[0]), []).append(str(pm[1]))

        pkg_rows = self.conn.execute(
            """
            SELECT code, name_pt, name_es, seller_scope, duration_days, is_sandbox
            FROM listing_packages WHERE is_active = 1 ORDER BY duration_days ASC
            """
        ).fetchall()

        packages = [
            SandboxPackagePricingRead(
                code=str(p[0]),
                namePt=str(p[1]),
                nameEs=str(p[2]),
                sellerScope=str(p[3]),
                durationDays=int(p[4]),
                amountMinor=SANDBOX_PACKAGE_PRICES.get(str(p[0]), (4900, "BRL"))[0],
                currencyCode=cast(
                    CurrencyCode, SANDBOX_PACKAGE_PRICES.get(str(p[0]), (4900, "BRL"))[1]
                ),
                isSandbox=bool(p[5]),
            )
            for p in pkg_rows
        ]

        return CommercialCatalogRead(
            plans=[
                SandboxPlanRead(
                    code=str(r[0]),
                    name=str(r[1]),
                    targetProfileType=str(r[2]),
                    billingCycle=str(r[3]),
                    amountMinor=int(r[4]),
                    currencyCode=cast(CurrencyCode, str(r[5])),
                    unlimitedListings=bool(r[6]),
                    aiCreditsMonthlyAllowance=int(r[7]),
                    pricingStatus=str(r[8]),
                    isSandbox=bool(r[9]),
                    modules=sorted(modules_by_plan.get(str(r[0]), [])),
                )
                for r in plan_rows
            ],
            modules=[
                SandboxModuleRead(key=str(m[0]), name=str(m[1]), description=str(m[2]))
                for m in mod_rows
            ],
            packages=packages,
            topups=[
                SandboxTopupRead(
                    code=t["code"],
                    name=t["name"],
                    credits=t["credits"],
                    amountMinor=t["amount_minor"],
                    currencyCode=cast(CurrencyCode, t["currency_code"]),
                    isSandbox=True,
                )
                for t in SANDBOX_CREDIT_TOPUPS
            ],
            pricingNotice=SANDBOX_PRICING_NOTICE,
            paymentsTestMode=payments_test_mode,
        )

    def get_summary(self, user_id: str) -> CommercialSummaryRead:
        self.ensure_seeded()
        acct = AutoStudioRepository(self.conn).get_or_create_credit_account(user_id)
        sub_rows = self.conn.execute(
            """
            SELECT s.id, s.plan_code, p.name, s.organization_id, s.status,
                   p.unlimited_listings, p.ai_credits_monthly_allowance,
                   s.starts_at, s.expires_at, s.is_sandbox
            FROM subscriptions s
            JOIN plans p ON p.code = s.plan_code
            WHERE s.user_id = ?
            ORDER BY s.created_at DESC
            """,
            (user_id,),
        ).fetchall()
        order_rows = self.conn.execute(
            """
            SELECT id, package_code, listing_id, amount_minor, currency_code,
                   status, paid_at, published_at, expires_at
            FROM publication_orders
            WHERE user_id = ?
            ORDER BY created_at DESC
            """,
            (user_id,),
        ).fetchall()
        notif_rows = self.conn.execute(
            """
            SELECT id, category, title, body, entity_type, entity_id, is_read, created_at
            FROM notifications
            WHERE user_id = ?
            ORDER BY created_at DESC LIMIT 30
            """,
            (user_id,),
        ).fetchall()

        return CommercialSummaryRead(
            subscriptions=[
                SubscriptionRead(
                    id=str(s[0]),
                    planCode=str(s[1]),
                    planName=str(s[2]),
                    organizationId=str(s[3]) if s[3] is not None else None,
                    status=str(s[4]),
                    unlimitedListings=bool(s[5]),
                    aiCreditsMonthlyAllowance=int(s[6]),
                    startsAt=str(s[7]),
                    expiresAt=str(s[8]),
                    isSandbox=bool(s[9]),
                )
                for s in sub_rows
            ],
            publicationOrders=[
                PublicationOrderRead(
                    id=str(o[0]),
                    packageCode=str(o[1]),
                    listingId=str(o[2]) if o[2] is not None else None,
                    amountMinor=int(o[3]),
                    currencyCode=cast(CurrencyCode, str(o[4])),
                    status=str(o[5]),
                    paidAt=str(o[6]) if o[6] is not None else None,
                    publishedAt=str(o[7]) if o[7] is not None else None,
                    expiresAt=str(o[8]) if o[8] is not None else None,
                    clockStarted=o[7] is not None,
                )
                for o in order_rows
            ],
            availableCredits=acct.available_credits,
            reservedCredits=acct.reserved_credits,
            notifications=[
                NotificationRead(
                    id=str(n[0]),
                    category=str(n[1]),
                    title=str(n[2]),
                    body=str(n[3]),
                    entityType=str(n[4]),
                    entityId=str(n[5]),
                    isRead=bool(n[6]),
                    createdAt=str(n[7]),
                )
                for n in notif_rows
            ],
        )

    def create_sandbox_checkout(
        self,
        user_id: str,
        payload: SandboxCheckoutRequest,
        *,
        payments_test_mode: bool,
    ) -> SandboxCheckoutResponse:
        self.ensure_seeded()

        existing = self.conn.execute(
            """
            SELECT id, user_id, target_type, target_id, status, amount_minor, currency_code
            FROM payment_attempts
            WHERE idempotency_key = ?
            """,
            (payload.idempotency_key,),
        ).fetchone()
        if existing is not None:
            if str(existing[1]) != user_id:
                raise PermissionDeniedError("Idempotency key belongs to another user.")
            return SandboxCheckoutResponse(
                attemptId=str(existing[0]),
                targetType=existing[2],
                targetId=str(existing[3]),
                status=str(existing[4]),
                amountMinor=int(existing[5]),
                currencyCode=cast(CurrencyCode, str(existing[6])),
                webhookResult=None,
            )

        if payload.organization_id and not self._has_org_membership(
            payload.organization_id, user_id
        ):
            raise PermissionDeniedError("Sem vínculo ativo com a organização informada.")

        now_dt = _utc_now_dt()
        now = _iso(now_dt)
        attempt_id = str(uuid4())
        target_id = str(uuid4())
        amount_minor = 0
        currency_code = "BRL"
        target_org_id = payload.organization_id

        if payload.target_type == "subscription":
            plan_row = self.conn.execute(
                """
                SELECT code, target_profile_type, amount_minor, currency_code
                FROM plans WHERE code = ? AND is_active = 1
                """,
                (payload.code,),
            ).fetchone()
            if plan_row is None:
                raise BusinessRuleError("Plano sandbox inválido ou inativo.")
            target_profile = str(plan_row[1])
            if target_profile == "dealer":
                if not target_org_id:
                    target_org_id = self._get_user_active_dealer_org_id(user_id)
                if not target_org_id:
                    raise BusinessRuleError(
                        "Planos de loja física exigem uma organização dealer ativa."
                    )
            amount_minor = int(plan_row[2])
            currency_code = str(plan_row[3])
        elif payload.target_type == "publication_order":
            pkg_row = self.conn.execute(
                "SELECT code FROM listing_packages WHERE code = ? AND is_active = 1",
                (payload.code,),
            ).fetchone()
            if pkg_row is None:
                raise BusinessRuleError("Pacote de publicação inválido ou inativo.")
            amount_minor, currency_code = SANDBOX_PACKAGE_PRICES.get(payload.code, (4900, "BRL"))
        else:
            topup = next((t for t in SANDBOX_CREDIT_TOPUPS if t["code"] == payload.code), None)
            if topup is None:
                raise BusinessRuleError("Pacote de créditos sandbox inválido.")
            amount_minor = topup["amount_minor"]
            currency_code = topup["currency_code"]
            target_id = payload.code

        def _insert_attempt() -> None:
            if payload.target_type == "subscription":
                expires = _iso(now_dt + timedelta(days=30))
                self.conn.execute(
                    """
                    INSERT INTO subscriptions (
                        id, user_id, organization_id, plan_code, status,
                        starts_at, expires_at, auto_renew, is_sandbox, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, 'past_due', ?, ?, 0, 1, ?, ?)
                    """,
                    (target_id, user_id, target_org_id, payload.code, now, expires, now, now),
                )
            elif payload.target_type == "publication_order":
                self.conn.execute(
                    """
                    INSERT INTO publication_orders (
                        id, user_id, package_code, listing_id, amount_minor, currency_code,
                        status, paid_at, published_at, expires_at, idempotency_key,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, NULL, ?, ?, 'pending', NULL, NULL, NULL, ?, ?, ?)
                    """,
                    (
                        target_id,
                        user_id,
                        payload.code,
                        amount_minor,
                        currency_code,
                        payload.idempotency_key,
                        now,
                        now,
                    ),
                )
            self.conn.execute(
                """
                INSERT INTO payment_attempts (
                    id, user_id, organization_id, target_type, target_id,
                    provider, amount_minor, currency_code, status, idempotency_key,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, 'sandbox_mock', ?, ?, 'pending', ?, ?, ?)
                """,
                (
                    attempt_id,
                    user_id,
                    target_org_id,
                    payload.target_type,
                    target_id,
                    amount_minor,
                    currency_code,
                    payload.idempotency_key,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert_attempt)

        webhook_result: SandboxWebhookResponse | None = None
        final_status = "pending"
        if payload.auto_confirm_sandbox:
            if not payments_test_mode:
                raise BusinessRuleError("Auto-confirmação sandbox permitida apenas em test mode.")
            event_payload = {
                "providerEventId": f"evt_auto_{attempt_id}",
                "eventType": "payment.succeeded",
                "attemptId": attempt_id,
            }
            raw_bytes = json.dumps(event_payload).encode("utf-8")
            sig = sign_sandbox_webhook(raw_bytes)
            webhook_result = self.process_payment_webhook(
                raw_body=raw_bytes,
                signature_header=sig,
                payload=SandboxWebhookPayload.model_validate(event_payload),
            )
            final_status = webhook_result.attempt_status

        return SandboxCheckoutResponse(
            attemptId=attempt_id,
            targetType=payload.target_type,
            targetId=target_id,
            status=final_status,
            amountMinor=amount_minor,
            currencyCode=cast(CurrencyCode, currency_code),
            webhookResult=webhook_result,
        )

    def _credit_account_topup(
        self,
        *,
        user_id: str,
        credits_to_add: int,
        idempotency_key: str,
        description: str,
    ) -> None:
        if credits_to_add <= 0:
            return
        acct = AutoStudioRepository(self.conn).get_or_create_credit_account(user_id)
        existing_ledger = self.conn.execute(
            "SELECT 1 FROM credit_ledger WHERE idempotency_key = ?",
            (idempotency_key,),
        ).fetchone()
        if existing_ledger is not None:
            return
        now = _utc_now()
        row = self.conn.execute(
            "SELECT available_credits, reserved_credits FROM credit_accounts WHERE id = ?",
            (acct.id,),
        ).fetchone()
        curr_avail = int(row[0]) if row else acct.available_credits
        curr_res = int(row[1]) if row else acct.reserved_credits
        new_avail = curr_avail + credits_to_add
        self.conn.execute(
            """
            UPDATE credit_accounts
            SET available_credits = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_avail, now, acct.id),
        )
        self.conn.execute(
            """
            INSERT INTO credit_ledger (
                id, account_id, reservation_id, entry_type,
                delta_available, delta_reserved,
                balance_available_after, balance_reserved_after,
                idempotency_key, description, created_at
            ) VALUES (?, ?, NULL, 'sandbox_topup', ?, 0, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid4()),
                acct.id,
                credits_to_add,
                new_avail,
                curr_res,
                idempotency_key,
                description,
                now,
            ),
        )

    def process_payment_webhook(
        self,
        *,
        raw_body: bytes,
        signature_header: str | None,
        payload: SandboxWebhookPayload,
    ) -> SandboxWebhookResponse:
        self.ensure_seeded()
        if not verify_sandbox_webhook_signature(raw_body, signature_header):
            raise WebhookSignatureError("Assinatura HMAC do webhook sandbox inválida ou ausente.")

        existing_evt = self.conn.execute(
            "SELECT id FROM payment_webhook_events WHERE provider_event_id = ?",
            (payload.provider_event_id,),
        ).fetchone()
        attempt_row = self.conn.execute(
            """
            SELECT id, user_id, organization_id, target_type, target_id, status
            FROM payment_attempts WHERE id = ?
            """,
            (payload.attempt_id,),
        ).fetchone()
        if attempt_row is None:
            raise ResourceNotFoundError("Tentativa de pagamento não encontrada.")

        if existing_evt is not None:
            return SandboxWebhookResponse(
                eventId=str(existing_evt[0]),
                duplicate=True,
                applied=False,
                attemptStatus=str(attempt_row[5]),
            )

        user_id = str(attempt_row[1])
        org_id = str(attempt_row[2]) if attempt_row[2] is not None else None
        target_type = str(attempt_row[3])
        target_id = str(attempt_row[4])
        now_dt = _utc_now_dt()
        now = _iso(now_dt)
        new_status = (
            "succeeded_sandbox" if payload.event_type == "payment.succeeded" else "failed_sandbox"
        )
        event_id = str(uuid4())

        # Garante conta de crédito existente antes da transação quando necessário
        if new_status == "succeeded_sandbox" and target_type in ("subscription", "credit_topup"):
            AutoStudioRepository(self.conn).get_or_create_credit_account(user_id)

        def _apply() -> None:
            self.conn.execute(
                """
                INSERT INTO payment_webhook_events (
                    id, provider, provider_event_id, event_type,
                    signature_valid, payload_json, processed_at
                ) VALUES (?, 'sandbox_mock', ?, ?, 1, ?, ?)
                """,
                (
                    event_id,
                    payload.provider_event_id,
                    payload.event_type,
                    raw_body.decode("utf-8", errors="replace"),
                    now,
                ),
            )
            self.conn.execute(
                """
                UPDATE payment_attempts
                SET status = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_status, now, payload.attempt_id),
            )

            if new_status == "succeeded_sandbox":
                if target_type == "subscription":
                    sub_row = self.conn.execute(
                        "SELECT plan_code FROM subscriptions WHERE id = ?",
                        (target_id,),
                    ).fetchone()
                    if sub_row is not None:
                        plan_code = str(sub_row[0])
                        plan_info = self.conn.execute(
                            "SELECT ai_credits_monthly_allowance, target_profile_type "
                            "FROM plans WHERE code = ?",
                            (plan_code,),
                        ).fetchone()
                        expires = _iso(now_dt + timedelta(days=30))
                        self.conn.execute(
                            """
                            UPDATE subscriptions
                            SET status = 'active', starts_at = ?, expires_at = ?, updated_at = ?
                            WHERE id = ?
                            """,
                            (now, expires, now, target_id),
                        )
                        if plan_info:
                            target_profile = str(plan_info[1])
                            self.conn.execute(
                                """
                                INSERT OR IGNORE INTO profiles (
                                    id, user_id, profile_type, status, display_name,
                                    country_code, preferred_locale, created_at, updated_at
                                )
                                SELECT ?, id, ?, 'active', name, 'BR', 'pt-BR', ?, ?
                                FROM user WHERE id = ?
                                """,
                                (str(uuid4()), target_profile, now, now, user_id),
                            )
                            pm_rows = self.conn.execute(
                                "SELECT module_key FROM plan_modules WHERE plan_code = ?",
                                (plan_code,),
                            ).fetchall()
                            subj_type = "organization" if org_id else "user"
                            subj_id = org_id if org_id else user_id
                            for pm in pm_rows:
                                self.conn.execute(
                                    """
                                    INSERT INTO entitlements (
                                        id, subject_type, subject_id, module_key,
                                        status, source, expires_at, created_at, updated_at
                                    ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)
                                    ON CONFLICT(subject_type, subject_id, module_key)
                                    DO UPDATE SET status='active', source=excluded.source,
                                                  expires_at=excluded.expires_at,
                                                  updated_at=excluded.updated_at
                                    """,
                                    (
                                        str(uuid4()),
                                        subj_type,
                                        subj_id,
                                        str(pm[0]),
                                        f"subscription:{plan_code}",
                                        expires,
                                        now,
                                        now,
                                    ),
                                )
                            allowance = int(plan_info[0])
                            self._credit_account_topup(
                                user_id=user_id,
                                credits_to_add=allowance,
                                idempotency_key=f"sub_credits:{target_id}:{payload.attempt_id}",
                                description=f"Franquia mensal IA limitada ({plan_code})",
                            )
                elif target_type == "publication_order":
                    self.conn.execute(
                        """
                        UPDATE publication_orders
                        SET status = 'paid_sandbox', paid_at = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (now, now, target_id),
                    )
                elif target_type == "credit_topup":
                    topup = next(
                        (t for t in SANDBOX_CREDIT_TOPUPS if t["code"] == target_id), None
                    )
                    if topup:
                        self._credit_account_topup(
                            user_id=user_id,
                            credits_to_add=topup["credits"],
                            idempotency_key=f"topup:{payload.attempt_id}",
                            description=f"Recarga sandbox ({topup['name']})",
                        )

                self._create_notification(
                    user_id=user_id,
                    category="payment_confirmed_sandbox",
                    title="Confirmação sandbox registrada",
                    body=f"Operação {target_type} ({target_id}) confirmada em modo sandbox.",
                    entity_type=target_type,
                    entity_id=target_id,
                )

            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="sandbox_webhook_processed",
                resource_type=target_type,
                resource_id=target_id,
                metadata={
                    "providerEventId": payload.provider_event_id,
                    "attemptStatus": new_status,
                },
            )
            self.conn.commit()

        run_with_lock_retry(_apply)

        return SandboxWebhookResponse(
            eventId=event_id,
            duplicate=False,
            applied=True,
            attemptStatus=new_status,
        )

    def simulate_subscription_expiration(
        self, user_id: str, subscription_id: str, *, app_env: str
    ) -> SubscriptionRead:
        if app_env == "production":
            raise PermissionDeniedError("Simulação de vencimento proibida em produção.")
        row = self.conn.execute(
            """
            SELECT s.id, s.user_id, s.organization_id, s.plan_code, p.name,
                   p.unlimited_listings, p.ai_credits_monthly_allowance, s.starts_at, s.is_sandbox
            FROM subscriptions s
            JOIN plans p ON p.code = s.plan_code
            WHERE s.id = ?
            """,
            (subscription_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Assinatura não encontrada.")
        org_id = str(row[2]) if row[2] is not None else None
        if str(row[1]) != user_id and not (org_id and self._has_org_membership(org_id, user_id)):
            raise PermissionDeniedError("Assinatura pertence a outro titular.")

        now_dt = _utc_now_dt()
        now = _iso(now_dt)
        past = _iso(now_dt - timedelta(hours=1))
        plan_code = str(row[3])
        subj_type = "organization" if org_id else "user"
        subj_id = org_id if org_id else str(row[1])

        def _expire() -> None:
            self.conn.execute(
                """
                UPDATE subscriptions
                SET status = 'expired', expires_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (past, now, subscription_id),
            )
            self.conn.execute(
                """
                UPDATE entitlements
                SET status = 'expired', expires_at = ?, updated_at = ?
                WHERE subject_type = ? AND subject_id = ? AND source = ?
                """,
                (past, now, subj_type, subj_id, f"subscription:{plan_code}"),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="subscription_expired_simulated",
                resource_type="subscription",
                resource_id=subscription_id,
                metadata={"planCode": plan_code},
            )
            self.conn.commit()

        run_with_lock_retry(_expire)
        return SubscriptionRead(
            id=str(row[0]),
            planCode=plan_code,
            planName=str(row[4]),
            organizationId=org_id,
            status="expired",
            unlimitedListings=bool(row[5]),
            aiCreditsMonthlyAllowance=int(row[6]),
            startsAt=str(row[7]),
            expiresAt=past,
            isSandbox=bool(row[8]),
        )

    def get_offer_threshold(self, listing_id: str, user_id: str) -> PrivateOfferThresholdRead:
        _, _, _, _, asking_cur = self._assert_listing_owner_or_org(listing_id, user_id)
        row = self.conn.execute(
            """
            SELECT offers_enabled, min_interesting_amount_minor, currency_code, updated_at
            FROM private_offer_thresholds WHERE listing_id = ?
            """,
            (listing_id,),
        ).fetchone()
        if row is None:
            return PrivateOfferThresholdRead(
                listingId=listing_id,
                offersEnabled=True,
                minInterestingAmountMinor=None,
                currencyCode=cast(CurrencyCode, asking_cur),
                updatedAt=_utc_now(),
            )
        return PrivateOfferThresholdRead(
            listingId=listing_id,
            offersEnabled=bool(row[0]),
            minInterestingAmountMinor=int(row[1]) if row[1] is not None else None,
            currencyCode=cast(CurrencyCode, str(row[2])),
            updatedAt=str(row[3]),
        )

    def upsert_offer_threshold(
        self,
        listing_id: str,
        user_id: str,
        payload: PrivateOfferThresholdUpdateRequest,
    ) -> PrivateOfferThresholdRead:
        owner_id, org_id, _, _, _ = self._assert_listing_owner_or_org(listing_id, user_id)
        now = _utc_now()

        def _save() -> None:
            self.conn.execute(
                """
                INSERT INTO private_offer_thresholds (
                    id, listing_id, owner_user_id, offers_enabled,
                    min_interesting_amount_minor, currency_code, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(listing_id) DO UPDATE SET
                    offers_enabled = excluded.offers_enabled,
                    min_interesting_amount_minor = excluded.min_interesting_amount_minor,
                    currency_code = excluded.currency_code,
                    updated_at = excluded.updated_at
                """,
                (
                    str(uuid4()),
                    listing_id,
                    owner_id,
                    1 if payload.offers_enabled else 0,
                    payload.min_interesting_amount_minor,
                    payload.currency_code,
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="private_offer_threshold_updated",
                resource_type="listing",
                resource_id=listing_id,
                metadata={"offersEnabled": payload.offers_enabled},
            )
            self.conn.commit()

        run_with_lock_retry(_save)
        return self.get_offer_threshold(listing_id, user_id)

    def create_offer(self, buyer_user_id: str, payload: OfferCreateRequest) -> OfferBuyerRead:
        verified_badge = self.conn.execute(
            """
            SELECT 1 FROM verification_badges
            WHERE subject_type = 'user' AND subject_id = ?
              AND badge_code = 'identity_verified' AND status = 'active'
            """,
            (buyer_user_id,),
        ).fetchone()
        if verified_badge is None:
            raise PermissionDeniedError(
                "Verificação de identidade pessoal obrigatória para enviar proposta formal."
            )

        row = self.conn.execute(
            """
            SELECT l.id, l.owner_user_id, l.organization_id, l.title, l.status,
                   t.offers_enabled, t.min_interesting_amount_minor, t.currency_code
            FROM listings l
            LEFT JOIN private_offer_thresholds t ON t.listing_id = l.id
            WHERE l.id = ?
            """,
            (payload.listing_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        if str(row[4]) != "published":
            raise BusinessRuleError("Ofertas disponíveis apenas para anúncios publicados.")
        seller_user_id = str(row[1])
        if seller_user_id == buyer_user_id:
            raise BusinessRuleError("O anunciante não pode enviar oferta ao próprio anúncio.")
        offers_enabled = True if row[5] is None else bool(row[5])
        if not offers_enabled:
            raise BusinessRuleError(
                "O anunciante desativou o recebimento de ofertas neste anúncio."
            )

        threshold_minor = int(row[6]) if row[6] is not None else None
        threshold_currency = str(row[7]) if row[7] is not None else None
        met_threshold = (
            threshold_minor is not None
            and threshold_currency == payload.currency_code
            and payload.amount_minor >= threshold_minor
        )
        offer_id = str(uuid4())
        org_id = str(row[2]) if row[2] is not None else None
        listing_title = str(row[3])
        now = _utc_now()

        def _insert_offer() -> None:
            self.conn.execute(
                """
                INSERT INTO offers (
                    id, listing_id, buyer_user_id, seller_user_id, organization_id,
                    amount_minor, currency_code, message, status,
                    met_private_threshold, viewed_at, archived_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, NULL, NULL, ?)
                """,
                (
                    offer_id,
                    payload.listing_id,
                    buyer_user_id,
                    seller_user_id,
                    org_id,
                    payload.amount_minor,
                    payload.currency_code,
                    payload.message.strip() if payload.message else None,
                    1 if met_threshold else 0,
                    now,
                ),
            )
            if met_threshold:
                self._create_notification(
                    user_id=seller_user_id,
                    category="offer_threshold_met",
                    title="Oferta atingiu seu limiar privado",
                    body=(
                        f"Você recebeu uma oferta em '{listing_title}' que atende "
                        "ao seu valor privado configurado."
                    ),
                    entity_type="offer",
                    entity_id=offer_id,
                )
            else:
                self._create_notification(
                    user_id=seller_user_id,
                    category="offer_received",
                    title="Nova oferta simples recebida",
                    body=f"Nova oferta registrada no anúncio '{listing_title}'.",
                    entity_type="offer",
                    entity_id=offer_id,
                )
            self._write_audit(
                actor_user_id=buyer_user_id,
                organization_id=org_id,
                action="offer_submitted",
                resource_type="offer",
                resource_id=offer_id,
                metadata={"listingId": payload.listing_id, "currencyCode": payload.currency_code},
            )
            self.conn.execute(
                """
                INSERT INTO listing_events (
                    id, listing_id, actor_user_id, visitor_fingerprint_hash,
                    event_type, source_channel, country_code, metadata_json, created_at
                ) VALUES (?, ?, ?, NULL, 'offer_submitted', 'web', NULL, ?, ?)
                """,
                (
                    str(uuid4()),
                    payload.listing_id,
                    buyer_user_id,
                    json.dumps({"offerId": offer_id}),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_insert_offer)
        return OfferBuyerRead(
            id=offer_id,
            listingId=payload.listing_id,
            listingTitle=listing_title,
            amountMinor=payload.amount_minor,
            currencyCode=payload.currency_code,
            message=payload.message.strip() if payload.message else None,
            status="received",
            createdAt=now,
            negotiationRuleNotice=NEGOTIATION_NOTICE,
        )

    def list_sent_offers(self, buyer_user_id: str) -> list[OfferBuyerRead]:
        rows = self.conn.execute(
            """
            SELECT o.id, o.listing_id, l.title, o.amount_minor, o.currency_code,
                   o.message, o.status, o.created_at
            FROM offers o
            JOIN listings l ON l.id = o.listing_id
            WHERE o.buyer_user_id = ?
            ORDER BY o.created_at DESC
            """,
            (buyer_user_id,),
        ).fetchall()
        return [
            OfferBuyerRead(
                id=str(r[0]),
                listingId=str(r[1]),
                listingTitle=str(r[2]),
                amountMinor=int(r[3]),
                currencyCode=cast(CurrencyCode, str(r[4])),
                message=str(r[5]) if r[5] is not None else None,
                status=cast(OfferStatus, str(r[6])),
                createdAt=str(r[7]),
                negotiationRuleNotice=NEGOTIATION_NOTICE,
            )
            for r in rows
        ]

    def list_received_offers(self, seller_user_id: str) -> OfferSellerListResponse:
        rows = self.conn.execute(
            """
            SELECT o.id, o.listing_id, l.title, u.name, o.amount_minor, o.currency_code,
                   p.amount_minor, o.message, o.status, o.met_private_threshold,
                   o.viewed_at, o.archived_at, o.created_at
            FROM offers o
            JOIN listings l ON l.id = o.listing_id
            JOIN listing_prices p ON p.listing_id = l.id AND p.is_current = 1
            JOIN user u ON u.id = o.buyer_user_id
            LEFT JOIN memberships m ON m.organization_id = o.organization_id
                                   AND m.user_id = ? AND m.status = 'active'
            WHERE o.seller_user_id = ? OR m.id IS NOT NULL
            ORDER BY o.created_at DESC
            """,
            (seller_user_id, seller_user_id),
        ).fetchall()
        items = [
            OfferSellerRead(
                id=str(r[0]),
                listingId=str(r[1]),
                listingTitle=str(r[2]),
                buyerDisplayName=str(r[3]),
                amountMinor=int(r[4]),
                currencyCode=cast(CurrencyCode, str(r[5])),
                listingAskingMinor=int(r[6]),
                message=str(r[7]) if r[7] is not None else None,
                status=cast(OfferStatus, str(r[8])),
                metPrivateThreshold=bool(r[9]),
                viewedAt=str(r[10]) if r[10] is not None else None,
                archivedAt=str(r[11]) if r[11] is not None else None,
                createdAt=str(r[12]),
            )
            for r in rows
        ]
        amounts = [i.amount_minor for i in items]
        metrics = OfferMetricsRead(
            totalCount=len(items),
            averageAmountMinor=int(sum(amounts) / len(amounts)) if amounts else None,
            maxAmountMinor=max(amounts) if amounts else None,
            archivedCount=sum(1 for i in items if i.status == "archived"),
            thresholdMetCount=sum(1 for i in items if i.met_private_threshold),
        )
        return OfferSellerListResponse(items=items, metrics=metrics)

    def update_offer_status(
        self, offer_id: str, user_id: str, payload: OfferStatusUpdateRequest
    ) -> OfferSellerRead:
        row = self.conn.execute(
            """
            SELECT o.listing_id, o.seller_user_id, o.organization_id, o.viewed_at, o.archived_at
            FROM offers o WHERE o.id = ?
            """,
            (offer_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Oferta não encontrada.")
        org_id = str(row[2]) if row[2] is not None else None
        if str(row[1]) != user_id and not (org_id and self._has_org_membership(org_id, user_id)):
            raise PermissionDeniedError("Apenas o anunciante pode atualizar o status desta oferta.")
        now = _utc_now()
        viewed_at = str(row[3]) if row[3] is not None else now
        archived_at = now if payload.status == "archived" else row[4]

        def _upd() -> None:
            self.conn.execute(
                """
                UPDATE offers
                SET status = ?, viewed_at = ?, archived_at = ?
                WHERE id = ?
                """,
                (payload.status, viewed_at, archived_at, offer_id),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action=f"offer_marked_{payload.status}",
                resource_type="offer",
                resource_id=offer_id,
                metadata={"listingId": str(row[0])},
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        updated = self.list_received_offers(user_id).items
        for item in updated:
            if item.id == offer_id:
                return item
        raise ResourceNotFoundError("Oferta não encontrada após atualização.")

    def get_exchange_preferences(self, listing_id: str) -> ExchangePreferenceRead:
        lrow = self.conn.execute(
            "SELECT accepts_exchange, exchange_notes, updated_at FROM listings WHERE id = ?",
            (listing_id,),
        ).fetchone()
        if lrow is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        row = self.conn.execute(
            """
            SELECT accepts_exchange, accepted_makes_json, min_model_year,
                   max_odometer_km, max_value_minor, currency_code,
                   accepts_higher_value, accepts_any_for_evaluation, notes, updated_at
            FROM exchange_preferences WHERE listing_id = ?
            """,
            (listing_id,),
        ).fetchone()
        if row is None:
            return ExchangePreferenceRead(
                listingId=listing_id,
                acceptsExchange=bool(lrow[0]),
                acceptedMakes=[],
                minModelYear=None,
                maxOdometerKm=None,
                maxValueMinor=None,
                currencyCode="BRL",
                acceptsHigherValue=False,
                acceptsAnyForEvaluation=bool(lrow[0]),
                notes=str(lrow[1]) if lrow[1] is not None else None,
                updatedAt=str(lrow[2]),
            )
        makes: list[str] = []
        if row[1]:
            try:
                makes = [str(x) for x in json.loads(str(row[1]))]
            except json.JSONDecodeError:
                makes = []
        return ExchangePreferenceRead(
            listingId=listing_id,
            acceptsExchange=bool(row[0]),
            acceptedMakes=makes,
            minModelYear=int(row[2]) if row[2] is not None else None,
            maxOdometerKm=int(row[3]) if row[3] is not None else None,
            maxValueMinor=int(row[4]) if row[4] is not None else None,
            currencyCode=cast(CurrencyCode, str(row[5])),
            acceptsHigherValue=bool(row[6]),
            acceptsAnyForEvaluation=bool(row[7]),
            notes=str(row[8]) if row[8] is not None else None,
            updatedAt=str(row[9]),
        )

    def upsert_exchange_preferences(
        self, listing_id: str, user_id: str, payload: ExchangePreferenceUpsertRequest
    ) -> ExchangePreferenceRead:
        owner_id, org_id, _, _, _ = self._assert_listing_owner_or_org(listing_id, user_id)
        now = _utc_now()

        def _save() -> None:
            self.conn.execute(
                """
                INSERT INTO exchange_preferences (
                    id, listing_id, owner_user_id, accepts_exchange, accepted_makes_json,
                    min_model_year, max_odometer_km, max_value_minor, currency_code,
                    accepts_higher_value, accepts_any_for_evaluation, notes, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(listing_id) DO UPDATE SET
                    accepts_exchange = excluded.accepts_exchange,
                    accepted_makes_json = excluded.accepted_makes_json,
                    min_model_year = excluded.min_model_year,
                    max_odometer_km = excluded.max_odometer_km,
                    max_value_minor = excluded.max_value_minor,
                    currency_code = excluded.currency_code,
                    accepts_higher_value = excluded.accepts_higher_value,
                    accepts_any_for_evaluation = excluded.accepts_any_for_evaluation,
                    notes = excluded.notes,
                    updated_at = excluded.updated_at
                """,
                (
                    str(uuid4()),
                    listing_id,
                    owner_id,
                    1 if payload.accepts_exchange else 0,
                    json.dumps(payload.accepted_makes),
                    payload.min_model_year,
                    payload.max_odometer_km,
                    payload.max_value_minor,
                    payload.currency_code,
                    1 if payload.accepts_higher_value else 0,
                    1 if payload.accepts_any_for_evaluation else 0,
                    payload.notes.strip() if payload.notes else None,
                    now,
                ),
            )
            self.conn.execute(
                "UPDATE listings SET accepts_exchange = ?, updated_at = ? WHERE id = ?",
                (1 if payload.accepts_exchange else 0, now, listing_id),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="exchange_preferences_updated",
                resource_type="listing",
                resource_id=listing_id,
                metadata={"acceptsExchange": payload.accepts_exchange},
            )
            self.conn.commit()

        run_with_lock_retry(_save)
        return self.get_exchange_preferences(listing_id)

    def create_exchange_proposal(
        self, proposer_user_id: str, payload: ExchangeProposalCreateRequest
    ) -> ExchangeProposalRead:
        target = self.conn.execute(
            "SELECT owner_user_id, title, status, accepts_exchange FROM listings WHERE id = ?",
            (payload.target_listing_id,),
        ).fetchone()
        if target is None:
            raise ResourceNotFoundError("Anúncio alvo não encontrado.")
        if str(target[2]) != "published":
            raise BusinessRuleError("Permuta só pode ser proposta para anúncios publicados.")
        target_owner_id = str(target[0])
        if target_owner_id == proposer_user_id:
            raise BusinessRuleError("Não é permitido propor permuta no próprio anúncio.")
        if not bool(target[3]):
            raise BusinessRuleError("Anúncio alvo não está marcado para aceitar permuta.")

        if payload.offered_vehicle_id:
            vrow = self.conn.execute(
                "SELECT owner_user_id, organization_id FROM vehicles WHERE id = ?",
                (payload.offered_vehicle_id,),
            ).fetchone()
            if vrow is None:
                raise ResourceNotFoundError("Veículo ofertado na permuta não encontrado.")
            v_org = str(vrow[1]) if vrow[1] is not None else None
            if str(vrow[0]) != proposer_user_id and not (
                v_org and self._has_org_membership(v_org, proposer_user_id)
            ):
                raise PermissionDeniedError("Veículo ofertado pertence a outro usuário.")

        proposer_org_id: str | None = None
        if payload.is_b2b:
            proposer_org_id = self._get_user_active_dealer_org_id(proposer_user_id)
            if not proposer_org_id:
                raise PermissionDeniedError(
                    "Propostas B2B são restritas a lojas/concessionárias habilitadas."
                )

        proposal_id = str(uuid4())
        now = _utc_now()
        title = str(target[1])

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO exchange_proposals (
                    id, target_listing_id, proposer_user_id, proposer_organization_id,
                    target_owner_user_id, offered_vehicle_id, offered_listing_id,
                    offered_summary, estimated_value_minor, cash_difference_minor,
                    currency_code, is_b2b, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)
                """,
                (
                    proposal_id,
                    payload.target_listing_id,
                    proposer_user_id,
                    proposer_org_id,
                    target_owner_id,
                    payload.offered_vehicle_id,
                    payload.offered_listing_id,
                    payload.offered_summary.strip(),
                    payload.estimated_value_minor,
                    payload.cash_difference_minor,
                    payload.currency_code,
                    1 if payload.is_b2b else 0,
                    now,
                    now,
                ),
            )
            self._create_notification(
                user_id=target_owner_id,
                category="exchange_proposal_received",
                title="Nova proposta de permuta recebida",
                body=f"Proposta de permuta recebida para '{title}'.",
                entity_type="exchange_proposal",
                entity_id=proposal_id,
            )
            self._write_audit(
                actor_user_id=proposer_user_id,
                organization_id=proposer_org_id,
                action="exchange_proposal_created",
                resource_type="exchange_proposal",
                resource_id=proposal_id,
                metadata={"targetListingId": payload.target_listing_id, "isB2b": payload.is_b2b},
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return ExchangeProposalRead(
            id=proposal_id,
            targetListingId=payload.target_listing_id,
            targetListingTitle=title,
            proposerUserId=proposer_user_id,
            proposerOrganizationId=proposer_org_id,
            offeredVehicleId=payload.offered_vehicle_id,
            offeredListingId=payload.offered_listing_id,
            offeredSummary=payload.offered_summary.strip(),
            estimatedValueMinor=payload.estimated_value_minor,
            cashDifferenceMinor=payload.cash_difference_minor,
            currencyCode=payload.currency_code,
            isB2b=payload.is_b2b,
            status="received",
            createdAt=now,
        )

    def list_exchange_proposals(self, user_id: str) -> list[ExchangeProposalRead]:
        rows = self.conn.execute(
            """
            SELECT ep.id, ep.target_listing_id, l.title, ep.proposer_user_id,
                   ep.proposer_organization_id, ep.offered_vehicle_id, ep.offered_listing_id,
                   ep.offered_summary, ep.estimated_value_minor, ep.cash_difference_minor,
                   ep.currency_code, ep.is_b2b, ep.status, ep.created_at
            FROM exchange_proposals ep
            JOIN listings l ON l.id = ep.target_listing_id
            WHERE ep.proposer_user_id = ? OR ep.target_owner_user_id = ?
            ORDER BY ep.created_at DESC
            """,
            (user_id, user_id),
        ).fetchall()
        return [
            ExchangeProposalRead(
                id=str(r[0]),
                targetListingId=str(r[1]),
                targetListingTitle=str(r[2]),
                proposerUserId=str(r[3]),
                proposerOrganizationId=str(r[4]) if r[4] is not None else None,
                offeredVehicleId=str(r[5]) if r[5] is not None else None,
                offeredListingId=str(r[6]) if r[6] is not None else None,
                offeredSummary=str(r[7]),
                estimatedValueMinor=int(r[8]) if r[8] is not None else None,
                cashDifferenceMinor=int(r[9]) if r[9] is not None else None,
                currencyCode=cast(CurrencyCode, str(r[10])),
                isB2b=bool(r[11]),
                status=cast(ExchangeProposalStatus, str(r[12])),
                createdAt=str(r[13]),
            )
            for r in rows
        ]

    def update_exchange_proposal_status(
        self, proposal_id: str, user_id: str, payload: ExchangeProposalStatusUpdateRequest
    ) -> ExchangeProposalRead:
        row = self.conn.execute(
            "SELECT target_owner_user_id FROM exchange_proposals WHERE id = ?",
            (proposal_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Proposta de permuta não encontrada.")
        if str(row[0]) != user_id:
            raise PermissionDeniedError("Apenas o destinatário pode atualizar esta proposta.")
        now = _utc_now()

        def _upd() -> None:
            self.conn.execute(
                "UPDATE exchange_proposals SET status = ?, updated_at = ? WHERE id = ?",
                (payload.status, now, proposal_id),
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        for item in self.list_exchange_proposals(user_id):
            if item.id == proposal_id:
                return item
        raise ResourceNotFoundError("Proposta não encontrada.")

    def upsert_dealer_b2b_visibility(
        self, listing_id: str, user_id: str, payload: DealerB2bVisibilityRequest
    ) -> DealerB2bInventoryItemRead:
        _, org_id, _, _, _ = self._assert_listing_owner_or_org(listing_id, user_id)
        if not org_id:
            raise PermissionDeniedError("Rede B2B exige anúncio pertencente a loja (dealer).")
        org_row = self.conn.execute(
            "SELECT org_type, name FROM organizations WHERE id = ?",
            (org_id,),
        ).fetchone()
        if org_row is None or str(org_row[0]) != "dealer":
            raise PermissionDeniedError("Apenas lojas (dealer) participam da rede B2B.")
        now = _utc_now()

        def _save() -> None:
            self.conn.execute(
                """
                INSERT INTO dealer_exchange_visibility (
                    id, listing_id, organization_id, enabled_for_b2b, wholesale_notes, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(listing_id) DO UPDATE SET
                    enabled_for_b2b = excluded.enabled_for_b2b,
                    wholesale_notes = excluded.wholesale_notes,
                    updated_at = excluded.updated_at
                """,
                (
                    str(uuid4()),
                    listing_id,
                    org_id,
                    1 if payload.enabled_for_b2b else 0,
                    payload.wholesale_notes.strip() if payload.wholesale_notes else None,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_save)
        items = self.list_dealer_b2b_network(user_id, include_disabled_own=True)
        for item in items:
            if item.listing_id == listing_id:
                return item
        raise ResourceNotFoundError("Item B2B não encontrado.")

    def list_dealer_b2b_network(
        self, user_id: str, *, include_disabled_own: bool = False
    ) -> list[DealerB2bInventoryItemRead]:
        dealer_org = self._get_user_active_dealer_org_id(user_id)
        if not dealer_org:
            raise PermissionDeniedError(
                "Acesso à rede B2B restrito a membros ativos de lojas/concessionárias."
            )
        filter_clause = (
            "WHERE d.enabled_for_b2b = 1 OR d.organization_id = ?"
            if include_disabled_own
            else "WHERE d.enabled_for_b2b = 1"
        )
        params = (dealer_org,) if include_disabled_own else ()
        rows = self.conn.execute(
            f"""
            SELECT d.listing_id, d.organization_id, o.name, l.title,
                   l.country_code, l.city, p.amount_minor, p.currency_code,
                   d.enabled_for_b2b, d.wholesale_notes, d.updated_at
            FROM dealer_exchange_visibility d
            JOIN listings l ON l.id = d.listing_id
            JOIN listing_prices p ON p.listing_id = l.id AND p.is_current = 1
            JOIN organizations o ON o.id = d.organization_id
            {filter_clause}
            ORDER BY d.updated_at DESC
            """,
            params,
        ).fetchall()
        return [
            DealerB2bInventoryItemRead(
                listingId=str(r[0]),
                organizationId=str(r[1]),
                organizationName=str(r[2]),
                title=str(r[3]),
                countryCode=cast(CountryCode, str(r[4])),
                city=str(r[5]),
                amountMinor=int(r[6]),
                currencyCode=cast(CurrencyCode, str(r[7])),
                enabledForB2b=bool(r[8]),
                wholesaleNotes=str(r[9]) if r[9] is not None else None,
                updatedAt=str(r[10]),
            )
            for r in rows
        ]

    def create_or_get_conversation(
        self, buyer_user_id: str, payload: ConversationCreateRequest
    ) -> ConversationRead:
        lrow = self.conn.execute(
            "SELECT id, owner_user_id, organization_id, title, status FROM listings WHERE id = ?",
            (payload.listing_id,),
        ).fetchone()
        if lrow is None:
            raise ResourceNotFoundError("Anúncio não encontrado.")
        seller_user_id = str(lrow[1])
        if seller_user_id == buyer_user_id:
            raise BusinessRuleError("Não é permitido abrir conversa como comprador consigo mesmo.")
        org_id = str(lrow[2]) if lrow[2] is not None else None
        listing_title = str(lrow[3])
        now = _utc_now()

        existing = self.conn.execute(
            """
            SELECT id, status, updated_at FROM conversations
            WHERE listing_id = ? AND buyer_user_id = ?
            ORDER BY created_at DESC LIMIT 1
            """,
            (payload.listing_id, buyer_user_id),
        ).fetchone()
        conv_id = str(existing[0]) if existing else str(uuid4())

        def _ensure() -> None:
            if existing is None:
                self.conn.execute(
                    """
                    INSERT INTO conversations (
                        id, listing_id, buyer_user_id, seller_user_id,
                        organization_id, subject, status, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)
                    """,
                    (
                        conv_id,
                        payload.listing_id,
                        buyer_user_id,
                        seller_user_id,
                        org_id,
                        f"Contato sobre {listing_title}",
                        now,
                        now,
                    ),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO conversation_members (
                        id, conversation_id, user_id, role_in_conversation, joined_at
                    ) VALUES (?, ?, ?, 'buyer', ?)
                    """,
                    (str(uuid4()), conv_id, buyer_user_id, now),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO conversation_members (
                        id, conversation_id, user_id, role_in_conversation, joined_at
                    ) VALUES (?, ?, ?, 'seller', ?)
                    """,
                    (str(uuid4()), conv_id, seller_user_id, now),
                )
            if payload.initial_message and payload.initial_message.strip():
                self.conn.execute(
                    """
                    INSERT INTO messages (
                        id, conversation_id, sender_user_id, body,
                        attachment_url, is_flagged_abuse, created_at
                    ) VALUES (?, ?, ?, ?, NULL, 0, ?)
                    """,
                    (str(uuid4()), conv_id, buyer_user_id, payload.initial_message.strip(), now),
                )
                self.conn.execute(
                    "UPDATE conversations SET updated_at = ? WHERE id = ?",
                    (now, conv_id),
                )
                self._create_notification(
                    user_id=seller_user_id,
                    category="chat_message_received",
                    title="Nova mensagem no chat interno",
                    body=f"Nova mensagem sobre '{listing_title}'.",
                    entity_type="conversation",
                    entity_id=conv_id,
                )
            self.conn.commit()

        run_with_lock_retry(_ensure)
        return ConversationRead(
            id=conv_id,
            listingId=payload.listing_id,
            listingTitle=listing_title,
            buyerUserId=buyer_user_id,
            sellerUserId=seller_user_id,
            subject=f"Contato sobre {listing_title}",
            status=str(existing[1]) if existing else "open",
            updatedAt=now if payload.initial_message else (str(existing[2]) if existing else now),
        )

    def _assert_conversation_member(self, conversation_id: str, user_id: str) -> tuple[str, str]:
        crow = self.conn.execute(
            "SELECT buyer_user_id, seller_user_id, status FROM conversations WHERE id = ?",
            (conversation_id,),
        ).fetchone()
        if crow is None:
            raise ResourceNotFoundError("Conversa não encontrada.")
        member = self.conn.execute(
            """
            SELECT role_in_conversation FROM conversation_members
            WHERE conversation_id = ? AND user_id = ?
            """,
            (conversation_id, user_id),
        ).fetchone()
        if member is None:
            raise PermissionDeniedError("Acesso negado: você não participa desta conversa.")
        return str(crow[0]), str(crow[1])

    def list_conversations(self, user_id: str) -> list[ConversationRead]:
        rows = self.conn.execute(
            """
            SELECT c.id, c.listing_id, l.title, c.buyer_user_id, c.seller_user_id,
                   c.subject, c.status, c.updated_at
            FROM conversations c
            JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
            JOIN listings l ON l.id = c.listing_id
            ORDER BY c.updated_at DESC
            """,
            (user_id,),
        ).fetchall()
        return [
            ConversationRead(
                id=str(r[0]),
                listingId=str(r[1]),
                listingTitle=str(r[2]),
                buyerUserId=str(r[3]),
                sellerUserId=str(r[4]),
                subject=str(r[5]),
                status=str(r[6]),
                updatedAt=str(r[7]),
            )
            for r in rows
        ]

    def list_messages(
        self, conversation_id: str, user_id: str, *, after: str | None = None, limit: int = 50
    ) -> list[MessageRead]:
        self._assert_conversation_member(conversation_id, user_id)
        if after:
            rows = self.conn.execute(
                """
                SELECT id, conversation_id, sender_user_id, body, attachment_url,
                       is_flagged_abuse, created_at
                FROM messages
                WHERE conversation_id = ? AND created_at > ?
                ORDER BY created_at ASC LIMIT ?
                """,
                (conversation_id, after, limit),
            ).fetchall()
        else:
            rows = self.conn.execute(
                """
                SELECT id, conversation_id, sender_user_id, body, attachment_url,
                       is_flagged_abuse, created_at
                FROM messages
                WHERE conversation_id = ?
                ORDER BY created_at ASC LIMIT ?
                """,
                (conversation_id, limit),
            ).fetchall()
        return [
            MessageRead(
                id=str(r[0]),
                conversationId=str(r[1]),
                senderUserId=str(r[2]),
                body=str(r[3]),
                attachmentUrl=str(r[4]) if r[4] is not None else None,
                isFlaggedAbuse=bool(r[5]),
                createdAt=str(r[6]),
            )
            for r in rows
        ]

    def send_message(
        self, conversation_id: str, user_id: str, payload: MessageCreateRequest
    ) -> MessageRead:
        buyer_id, seller_id = self._assert_conversation_member(conversation_id, user_id)
        conv_status = self.conn.execute(
            "SELECT status FROM conversations WHERE id = ?", (conversation_id,)
        ).fetchone()
        if conv_status and str(conv_status[0]) == "blocked":
            raise BusinessRuleError("Conversa bloqueada após denúncia de abuso.")
        msg_id = str(uuid4())
        now = _utc_now()
        recipient_id = seller_id if user_id == buyer_id else buyer_id

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO messages (
                    id, conversation_id, sender_user_id, body,
                    attachment_url, is_flagged_abuse, created_at
                ) VALUES (?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    msg_id,
                    conversation_id,
                    user_id,
                    payload.body.strip(),
                    payload.attachment_url,
                    now,
                ),
            )
            self.conn.execute(
                "UPDATE conversations SET updated_at = ? WHERE id = ?",
                (now, conversation_id),
            )
            self._create_notification(
                user_id=recipient_id,
                category="chat_message_received",
                title="Nova mensagem recebida",
                body=payload.body.strip()[:120],
                entity_type="conversation",
                entity_id=conversation_id,
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return MessageRead(
            id=msg_id,
            conversationId=conversation_id,
            senderUserId=user_id,
            body=payload.body.strip(),
            attachmentUrl=payload.attachment_url,
            isFlaggedAbuse=False,
            createdAt=now,
        )

    def report_conversation_abuse(
        self, conversation_id: str, user_id: str, payload: ConversationReportRequest
    ) -> ConversationRead:
        self._assert_conversation_member(conversation_id, user_id)
        now = _utc_now()

        def _blk() -> None:
            self.conn.execute(
                "UPDATE conversations SET status = 'blocked', updated_at = ? WHERE id = ?",
                (now, conversation_id),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=None,
                action="conversation_abuse_reported",
                resource_type="conversation",
                resource_id=conversation_id,
                metadata={"reason": payload.reason.strip()},
            )
            self.conn.commit()

        run_with_lock_retry(_blk)
        for item in self.list_conversations(user_id):
            if item.id == conversation_id:
                return item
        raise ResourceNotFoundError("Conversa não encontrada.")

    def track_whatsapp_click(
        self, listing_id: str, user_id: str | None
    ) -> WhatsAppClickResponse:
        from app.modules.qr_sellers.repository import QrSellersRepository
        from app.modules.qr_sellers.schemas import WhatsAppContactRequest

        if user_id:
            try:
                contact = QrSellersRepository(self.conn).resolve_whatsapp_contact(
                    listing_id, user_id, WhatsAppContactRequest(source="direct")
                )
                if contact.available and contact.whatsapp_url:
                    return WhatsAppClickResponse(
                        listingId=contact.listing_id,
                        whatsappUrl=contact.whatsapp_url,
                        logged=True,
                    )
            except BusinessRuleError:
                pass

        row = self.conn.execute(
            """
            SELECT title, city, organization_id
            FROM listings WHERE id = ? AND status = 'published'
            """,
            (listing_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Anúncio publicado não encontrado.")
        title = str(row[0])
        org_id = str(row[2]) if row[2] is not None else None
        now = _utc_now()
        msg = f"Olá! Vi o anúncio '{title}' na plataforma automotiva (ref: {listing_id[:8]})."
        wa_url = f"https://wa.me/?text={urllib.parse.quote(msg)}"

        def _log() -> None:
            self.conn.execute(
                """
                INSERT INTO outbox_events (
                    id, channel, recipient_user_id, payload_json, status, created_at
                ) VALUES (?, 'whatsapp_link_click', ?, ?, 'sandbox_logged', ?)
                """,
                (
                    str(uuid4()),
                    user_id,
                    json.dumps({"listingId": listing_id, "origin": "listing_detail"}),
                    now,
                ),
            )
            self._write_audit(
                actor_user_id=user_id,
                organization_id=org_id,
                action="whatsapp_link_clicked",
                resource_type="listing",
                resource_id=listing_id,
                metadata={"listingId": listing_id},
            )
            self.conn.execute(
                """
                INSERT INTO listing_events (
                    id, listing_id, organization_id, actor_user_id, visitor_fingerprint_hash,
                    event_type, source_channel, country_code, is_bot_filtered,
                    metadata_json, created_at
                ) VALUES (?, ?, ?, ?, NULL, 'whatsapp_click', 'whatsapp', NULL, 0, ?, ?)
                """,
                (
                    str(uuid4()),
                    listing_id,
                    org_id,
                    user_id,
                    json.dumps({"origin": "listing_detail"}),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_log)
        return WhatsAppClickResponse(listingId=listing_id, whatsappUrl=wa_url, logged=True)

    def mark_notification_read(self, notification_id: str, user_id: str) -> NotificationRead:
        row = self.conn.execute(
            """
            SELECT id, user_id, category, title, body, entity_type, entity_id, created_at
            FROM notifications WHERE id = ?
            """,
            (notification_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Notificação não encontrada.")
        if str(row[1]) != user_id:
            raise PermissionDeniedError("Notificação pertence a outro usuário.")

        def _read() -> None:
            self.conn.execute(
                "UPDATE notifications SET is_read = 1 WHERE id = ?",
                (notification_id,),
            )
            self.conn.commit()

        run_with_lock_retry(_read)
        return NotificationRead(
            id=str(row[0]),
            category=str(row[2]),
            title=str(row[3]),
            body=str(row[4]),
            entityType=str(row[5]),
            entityId=str(row[6]),
            isRead=True,
            createdAt=str(row[7]),
        )

    @staticmethod
    def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        r = 6371.0
        dlat = math.radians(lat2 - lat1)
        dlon = math.radians(lon2 - lon1)
        a = (
            math.sin(dlat / 2) ** 2
            + math.cos(math.radians(lat1))
            * math.cos(math.radians(lat2))
            * math.sin(dlon / 2) ** 2
        )
        return round(r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)

    @staticmethod
    def _parse_hours(raw: Any) -> dict[str, list[list[str]]] | None:
        if not raw:
            return None
        try:
            parsed = json.loads(str(raw))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None

    def _resolve_dealer_org(self, org_or_slug: str) -> tuple[Any, ...]:
        org = self.conn.execute(
            """
            SELECT id, slug, name, org_type, country_code, state_code, city,
                   verification_status, commercial_address, trade_description,
                   opening_hours_json, logo_url, banner_url,
                   commercial_whatsapp, commercial_phone, commercial_email
            FROM organizations
            WHERE id = ? OR slug = ?
            LIMIT 1
            """,
            (org_or_slug, org_or_slug),
        ).fetchone()
        if org is None or str(org[3]) != "dealer":
            raise ResourceNotFoundError("Loja/concessionária não encontrada.")
        return tuple(org)

    def get_public_dealer_branches(
        self,
        org_or_slug: str,
        *,
        near_lat: float | None = None,
        near_lng: float | None = None,
    ) -> list[DealerBranchPublicRead]:
        org = self._resolve_dealer_org(org_or_slug)
        organization_id = str(org[0])
        org_hours = self._parse_hours(org[10])
        branches = self.conn.execute(
            """
            SELECT b.id, b.name, b.country_code, b.city, b.is_headquarters,
                   bl.latitude, bl.longitude, bl.formatted_address, bl.pin_confirmed_at,
                   EXISTS(
                     SELECT 1 FROM verification_badges vb
                     WHERE vb.subject_type = 'branch'
                       AND vb.subject_id = b.id
                       AND vb.badge_code = 'physical_store_verified'
                       AND vb.status = 'active'
                   ),
                   b.opening_hours_json
            FROM branches b
            LEFT JOIN branch_locations bl ON bl.branch_id = b.id
            WHERE b.organization_id = ?
            ORDER BY b.is_headquarters DESC, b.name ASC
            """,
            (organization_id,),
        ).fetchall()
        result: list[DealerBranchPublicRead] = []
        for b in branches:
            lat = float(b[5]) if b[5] is not None else None
            lng = float(b[6]) if b[6] is not None else None
            dist_km: float | None = None
            if near_lat is not None and near_lng is not None and lat is not None and lng is not None:
                dist_km = self._haversine_km(near_lat, near_lng, lat, lng)
            branch_hours = self._parse_hours(b[10]) or org_hours
            result.append(
                DealerBranchPublicRead(
                    id=str(b[0]),
                    name=str(b[1]),
                    countryCode=str(b[2]),
                    city=str(b[3]),
                    isHeadquarters=bool(b[4]),
                    latitude=lat,
                    longitude=lng,
                    formattedAddress=str(b[7]) if b[7] is not None else None,
                    pinConfirmed=b[8] is not None,
                    physicalStoreVerified=bool(b[9]),
                    openingHours=branch_hours,
                    distanceKm=dist_km,
                )
            )
        if near_lat is not None and near_lng is not None:
            result.sort(key=lambda item: (item.distance_km is None, item.distance_km or 0.0))
        return result

    def get_dealer_contacts_authenticated(
        self,
        org_or_slug: str,
        user_id: str,
        *,
        branch_id: str | None = None,
    ) -> DealerContactsRead:
        org = self._resolve_dealer_org(org_or_slug)
        organization_id = str(org[0])
        whatsapp = str(org[13]) if org[13] else None
        phone = str(org[14]) if org[14] else None
        email = str(org[15]) if org[15] else None
        resolved_branch_id: str | None = None
        if branch_id:
            b_row = self.conn.execute(
                """
                SELECT id, commercial_whatsapp, commercial_phone, commercial_email
                FROM branches
                WHERE id = ? AND organization_id = ?
                """,
                (branch_id, organization_id),
            ).fetchone()
            if b_row is not None:
                resolved_branch_id = str(b_row[0])
                whatsapp = str(b_row[1]) if b_row[1] else whatsapp
                phone = str(b_row[2]) if b_row[2] else phone
                email = str(b_row[3]) if b_row[3] else email

        now = _utc_now()
        try:
            self.conn.execute(
                """
                INSERT INTO store_events (
                    id, organization_id, branch_id, event_type,
                    actor_user_id, visitor_key, metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    organization_id,
                    resolved_branch_id,
                    "contact_revealed",
                    user_id,
                    None,
                    json.dumps({"source": "storefront"}),
                    now,
                ),
            )
            self.conn.commit()
        except Exception:
            pass

        return DealerContactsRead(
            organizationId=organization_id,
            branchId=resolved_branch_id,
            commercialWhatsapp=whatsapp,
            commercialPhone=phone,
            commercialEmail=email,
        )

    def get_public_dealer_storefront(
        self,
        org_or_slug: str,
        *,
        q: str | None = None,
        make: str | None = None,
        min_year: int | None = None,
        max_year: int | None = None,
        max_price_minor: int | None = None,
        near_lat: float | None = None,
        near_lng: float | None = None,
    ) -> DealerStorefrontRead:
        org = self._resolve_dealer_org(org_or_slug)
        organization_id = str(org[0])
        branches = self.get_public_dealer_branches(
            organization_id, near_lat=near_lat, near_lng=near_lng
        )
        mkt_repo = MarketplaceRepository(self.conn)
        rows = mkt_repo._query_listing_rows()
        org_listing_ids = {
            str(r[0])
            for r in self.conn.execute(
                "SELECT id FROM listings WHERE organization_id = ? AND status = 'published'",
                (organization_id,),
            ).fetchall()
        }
        summaries = [
            mkt_repo._row_to_summary(tuple(r), criteria=None)
            for r in rows
            if str(r[0]) in org_listing_ids
        ]
        if q:
            q_low = q.strip().lower()
            summaries = [
                s
                for s in summaries
                if q_low in s.title.lower()
                or q_low in (s.make_name or "").lower()
                or q_low in (s.model_name or "").lower()
            ]
        if make:
            m_low = make.strip().lower()
            summaries = [s for s in summaries if (s.make_name or "").lower() == m_low]
        if min_year is not None:
            summaries = [s for s in summaries if (s.model_year or 0) >= min_year]
        if max_year is not None:
            summaries = [s for s in summaries if (s.model_year or 9999) <= max_year]
        if max_price_minor is not None:
            summaries = [s for s in summaries if s.amount_minor <= max_price_minor]

        reviews: list[DealerReviewPublicRead] = []
        review_average: float | None = None
        review_count = 0
        try:
            rev_rows = self.conn.execute(
                """
                SELECT r.id, r.rating, r.comment, COALESCE(u.name, 'Usuário'), r.created_at
                FROM seller_reviews r
                LEFT JOIN user u ON u.id = r.reviewer_user_id
                WHERE r.subject_type = 'organization'
                  AND r.subject_id = ?
                  AND r.status = 'published'
                ORDER BY r.created_at DESC
                LIMIT 20
                """,
                (organization_id,),
            ).fetchall()
            reviews = [
                DealerReviewPublicRead(
                    id=str(rv[0]),
                    rating=int(rv[1]),
                    comment=str(rv[2]),
                    reviewerName=str(rv[3]),
                    createdAt=str(rv[4]),
                )
                for rv in rev_rows
            ]
            review_count = len(reviews)
            if review_count > 0:
                review_average = round(sum(r.rating for r in reviews) / review_count, 2)
        except Exception:
            reviews = []

        ver_status = str(org[7])
        any_branch_verified = any(b.physical_store_verified for b in branches)
        return DealerStorefrontRead(
            organizationId=organization_id,
            slug=str(org[1]) if org[1] else None,
            name=str(org[2]),
            orgType=str(org[3]),
            countryCode=str(org[4]),
            stateCode=str(org[5]) if org[5] else None,
            city=str(org[6]) if org[6] else None,
            verificationStatus=ver_status,
            # Selo público vem exclusivamente da verificação física das filiais.
            verifiedBadgeVisible=any_branch_verified,
            commercialAddress=str(org[8]) if org[8] is not None else None,
            tradeDescription=str(org[9]) if org[9] is not None else None,
            openingHours=self._parse_hours(org[10]),
            logoUrl=str(org[11]) if org[11] is not None else None,
            bannerUrl=str(org[12]) if org[12] is not None else None,
            reviewAverage=review_average,
            reviewCount=review_count,
            reviews=reviews,
            branches=branches,
            listings=summaries,
        )

    def _resolve_pro_seller(self, user_or_slug: str) -> tuple[Any, ...]:
        pro = self.conn.execute(
            """
            SELECT user_id, display_name, country_code, region_label, specialties_json,
                   slug, trade_description, logo_url, banner_url, facade_url,
                   commercial_whatsapp, commercial_phone, commercial_email
            FROM profiles
            WHERE (user_id = ? OR slug = ?)
              AND profile_type = 'independent_pro'
              AND status = 'active'
            LIMIT 1
            """,
            (user_or_slug, user_or_slug),
        ).fetchone()
        if pro is None:
            raise ResourceNotFoundError("Perfil PRO independente não encontrado.")
        return tuple(pro)

    def get_pro_seller_contacts_authenticated(
        self, user_or_slug: str, actor_user_id: str
    ) -> ProSellerContactsRead:
        pro = self._resolve_pro_seller(user_or_slug)
        seller_user_id = str(pro[0])
        return ProSellerContactsRead(
            userId=seller_user_id,
            commercialWhatsapp=str(pro[10]) if pro[10] else None,
            commercialPhone=str(pro[11]) if pro[11] else None,
            commercialEmail=str(pro[12]) if pro[12] else None,
        )

    def get_public_pro_seller_profile(self, user_or_slug: str) -> ProSellerPublicRead:
        pro = self._resolve_pro_seller(user_or_slug)
        user_id = str(pro[0])
        specialties: list[str] = []
        if pro[4]:
            try:
                specialties = [str(s) for s in json.loads(str(pro[4]))]
            except json.JSONDecodeError:
                specialties = []
        mkt_repo = MarketplaceRepository(self.conn)
        rows = mkt_repo._query_listing_rows()
        seller_listing_ids = {
            str(r[0])
            for r in self.conn.execute(
                """
                SELECT id FROM listings
                WHERE owner_user_id = ? AND organization_id IS NULL AND status = 'published'
                """,
                (user_id,),
            ).fetchall()
        }
        summaries = [
            mkt_repo._row_to_summary(tuple(r), criteria=None)
            for r in rows
            if str(r[0]) in seller_listing_ids
        ]
        identity_verified = bool(
            self.conn.execute(
                """
                SELECT 1 FROM verification_badges
                WHERE subject_type = 'user'
                  AND subject_id = ?
                  AND badge_code = 'identity_verified'
                  AND status = 'active'
                LIMIT 1
                """,
                (user_id,),
            ).fetchone()
        )
        # Loja virtual nunca recebe selo físico automaticamente (nem por foto de fachada).
        has_physical_store = False

        reviews: list[DealerReviewPublicRead] = []
        review_average: float | None = None
        review_count = 0
        try:
            rev_rows = self.conn.execute(
                """
                SELECT r.id, r.rating, r.comment, COALESCE(u.name, 'Usuário'), r.created_at
                FROM seller_reviews r
                LEFT JOIN user u ON u.id = r.reviewer_user_id
                WHERE r.subject_type = 'user'
                  AND r.subject_id = ?
                  AND r.status = 'published'
                ORDER BY r.created_at DESC
                LIMIT 20
                """,
                (user_id,),
            ).fetchall()
            reviews = [
                DealerReviewPublicRead(
                    id=str(rv[0]),
                    rating=int(rv[1]),
                    comment=str(rv[2]),
                    reviewerName=str(rv[3]),
                    createdAt=str(rv[4]),
                )
                for rv in rev_rows
            ]
            review_count = len(reviews)
            if review_count > 0:
                review_average = round(sum(r.rating for r in reviews) / review_count, 2)
        except Exception:
            reviews = []

        return ProSellerPublicRead(
            userId=user_id,
            slug=str(pro[5]) if pro[5] else None,
            displayName=str(pro[1]),
            countryCode=str(pro[2]),
            regionLabel=str(pro[3]) if pro[3] is not None else None,
            specialties=specialties,
            tradeDescription=str(pro[6]) if pro[6] is not None else None,
            logoUrl=str(pro[7]) if pro[7] is not None else None,
            bannerUrl=str(pro[8]) if pro[8] is not None else None,
            facadeUrl=str(pro[9]) if pro[9] is not None else None,
            identityVerified=identity_verified,
            hasPhysicalStore=has_physical_store,
            reviewAverage=review_average,
            reviewCount=review_count,
            reviews=reviews,
            listings=summaries,
        )
