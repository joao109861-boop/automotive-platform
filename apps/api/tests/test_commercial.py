"""Testes Etapa 07 — Comercialização, Monetização Sandbox, Ofertas, Permutas, Chat e Vitrines."""

from __future__ import annotations

import hashlib
import json
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import jwt
import libsql
import pytest
from cryptography.hazmat.primitives.asymmetric import ed25519
from fastapi.testclient import TestClient
from jwt.algorithms import OKPAlgorithm

from app.core.config import MONOREPO_ROOT, Settings, get_settings
from app.core.security import JWKSJwtVerifier, get_jwt_verifier
from app.main import create_app
from app.modules.commercial.constants import sign_sandbox_webhook
from app.modules.vehicle_master.repository import VehicleMasterRepository
from tests.test_autostudio import _build_vehicle_jpeg_with_exif

DRIZZLE_MIGRATION_DIR = MONOREPO_ROOT / "packages" / "database" / "migrations"


def _apply_migrations(db_path: Path) -> None:
    sql_files = sorted(DRIZZLE_MIGRATION_DIR.glob("*.sql"))
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        for sql_file in sql_files:
            raw_sql = sql_file.read_text(encoding="utf-8")
            for statement in raw_sql.split("--> statement-breakpoint"):
                cleaned = statement.strip()
                if cleaned:
                    conn.execute(cleaned)
        conn.commit()
    finally:
        conn.close()


def _seed_user(
    db_path: Path,
    user_id: str,
    email: str,
    *,
    profile_type: str = "private_seller",
    org_id: str | None = None,
    with_vehicle: bool = True,
) -> str | None:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    veh_id = f"veh-{user_id}-{uuid4().hex[:6]}" if with_vehicle else None
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT INTO user (id, name, email, email_verified, created_at, updated_at)"
            " VALUES (?, ?, ?, 0, ?, ?)",
            (user_id, f"User {user_id}", email, now_ms, now_ms),
        )
        conn.execute(
            "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (f"sess-{user_id}", now_ms + 3_600_000, f"tok-{user_id}", now_ms, now_ms, user_id),
        )
        conn.execute(
            "INSERT INTO profiles (id, user_id, profile_type, status, display_name,"
            " country_code, preferred_locale, region_label, created_at, updated_at)"
            " VALUES (?, ?, ?, 'active', ?, 'BR', 'pt-BR', 'Curitiba / PR', ?, ?)",
            (f"prof-{user_id}", user_id, profile_type, f"Nome {user_id}", now_iso, now_iso),
        )
        if org_id:
            conn.execute(
                "INSERT INTO organizations (id, slug, org_type, name, country_code,"
                " verification_status, commercial_address, created_by_user_id,"
                " created_at, updated_at)"
                " VALUES (?, ?, 'dealer', 'Concessionária Curitiba Sul', 'BR',"
                " 'unverified', 'Av. Sete de Setembro, 1000', ?, ?, ?)",
                (org_id, f"slug-{org_id}", user_id, now_iso, now_iso),
            )
            conn.execute(
                "INSERT OR IGNORE INTO roles (id, scope, description)"
                " VALUES ('owner', 'organization', 'Owner')",
            )
            conn.execute(
                "INSERT INTO memberships (id, organization_id, user_id, role_id,"
                " status, created_at, updated_at)"
                " VALUES (?, ?, ?, 'owner', 'active', ?, ?)",
                (f"mem-{user_id}", org_id, user_id, now_iso, now_iso),
            )
        if veh_id:
            conn.execute(
                "INSERT INTO vehicles (id, configuration_id, owner_user_id, organization_id,"
                " manufacture_year, model_year, origin_market_code, sale_country_code,"
                " steering_position, steering_conversion_status, exterior_color,"
                " current_odometer_km, status, created_at, updated_at)"
                " VALUES (?, 'cfg-toyota-corolla-br-2023-hybrid', ?, ?, 2023, 2023, 'BR', 'BR',"
                " 'LHD', 'original', 'Cinza Grafite', 18000, 'registered', ?, ?)",
                (veh_id, user_id, org_id, now_iso, now_iso),
            )
            conn.execute(
                "INSERT INTO vehicle_identifiers (id, vehicle_id, identifier_type, normalized_hash,"
                " masked_value, is_iso_standard, validation_status, created_at)"
                " VALUES (?, ?, 'chassis_non_standard', ?, 'COM****999',"
                " 0, 'valid_non_standard', ?)",
                (
                    f"vid-{veh_id}",
                    veh_id,
                    hashlib.sha256(veh_id.encode("utf-8")).hexdigest(),
                    now_iso,
                ),
            )
        conn.commit()
    finally:
        conn.close()
    return veh_id


def _prepare_ready_draft(
    client: TestClient, token: str, veh_id: str, title: str
) -> str:
    headers = {"Authorization": f"Bearer {token}"}
    draft_res = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": title, "currencyCode": "BRL"},
    )
    assert draft_res.status_code == 201, draft_res.text
    draft_id = draft_res.json()["id"]

    raw_jpg = _build_vehicle_jpeg_with_exif()
    sess_res = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "front.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
        },
    )
    assert sess_res.status_code == 201, sess_res.text
    sess = sess_res.json()

    up_res = client.post(
        sess["uploadUrl"],
        headers=headers,
        files={"file": ("front.jpg", raw_jpg, "image/jpeg")},
        data={"uploadToken": sess["uploadToken"], "plateDetected": "true"},
    )
    assert up_res.status_code in (200, 201), up_res.text
    anon_ver = next(
        v for v in up_res.json()["versions"] if v["versionKind"] == "public_original_anonymized"
    )

    app_res = client.post(
        "/api/v1/media/approvals",
        headers=headers,
        json={"draftId": draft_id, "mediaVersionIds": [anon_ver["id"]], "decision": "approved"},
    )
    assert app_res.status_code == 200, app_res.text
    return draft_id


@pytest.fixture()
def comm_harness(tmp_path: Path):
    db_path = tmp_path / "commercial.db"
    _apply_migrations(db_path)

    conn = libsql.connect(str(db_path))
    try:
        VehicleMasterRepository(conn).import_authorized_fixture()
    finally:
        conn.close()

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "comm-test-key"
    public_jwk["alg"] = "EdDSA"
    public_jwk["use"] = "sig"

    verifier = JWKSJwtVerifier(
        issuer="http://localhost:3000",
        audience="automotive-platform-api",
        static_jwks={"keys": [public_jwk]},
    )
    settings = Settings(
        APP_ENV="test",
        TURSO_DATABASE_URL=f"file:{db_path.as_posix()}",
        AUTH_REQUIRE_ACTIVE_SESSION=True,
        AI_PAID_CALLS_ENABLED=False,
        NOTIFICATIONS_TEST_MODE=True,
        PAYMENTS_TEST_MODE=True,
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_jwt_verifier] = lambda: verifier

    def make_jwt(user_id: str) -> str:
        return jwt.encode(
            {
                "sub": user_id,
                "iss": "http://localhost:3000",
                "aud": "automotive-platform-api",
                "exp": datetime.now(UTC) + timedelta(minutes=15),
            },
            private_key,
            algorithm="EdDSA",
            headers={"kid": "comm-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_commercial_packages_webhooks_subscriptions_offers_exchanges_b2b_and_chat(
    comm_harness,
) -> None:
    client, db_path, make_jwt = comm_harness

    seller_veh = _seed_user(
        db_path, "seller-a", "sellera@example.com", profile_type="private_seller"
    )
    buyer_veh = _seed_user(db_path, "buyer-b", "buyerb@example.com", profile_type="buyer")
    dealer_veh = _seed_user(
        db_path,
        "dealer-c",
        "dealerc@example.com",
        profile_type="dealer",
        org_id="org-dealer-curitiba",
    )
    pro_veh = _seed_user(db_path, "pro-d", "prod@example.com", profile_type="independent_pro")

    assert seller_veh and buyer_veh and dealer_veh and pro_veh

    seller_headers = {"Authorization": f"Bearer {make_jwt('seller-a')}"}
    buyer_headers = {"Authorization": f"Bearer {make_jwt('buyer-b')}"}
    dealer_headers = {"Authorization": f"Bearer {make_jwt('dealer-c')}"}
    pro_headers = {"Authorization": f"Bearer {make_jwt('pro-d')}"}

    # 1. Catálogo sandbox e webhook HMAC com idempotência
    cat_res = client.get("/api/v1/plans")
    assert cat_res.status_code == 200
    assert cat_res.json()["paymentsTestMode"] is True
    assert any(p["code"] == "pro_independent_monthly" for p in cat_res.json()["plans"])

    pending_res = client.post(
        "/api/v1/payments/sandbox/checkout",
        headers=seller_headers,
        json={
            "targetType": "publication_order",
            "code": "sandbox_private_30d",
            "idempotencyKey": "ord-idem-1",
            "autoConfirmSandbox": False,
        },
    )
    assert pending_res.status_code == 201
    attempt_id = pending_res.json()["attemptId"]
    order_id = pending_res.json()["targetId"]

    webhook_payload = {
        "providerEventId": "evt_test_pkg_1",
        "eventType": "payment.succeeded",
        "attemptId": attempt_id,
    }
    raw_wh = json.dumps(webhook_payload).encode("utf-8")

    # Assinatura inválida deve retornar 401
    bad_wh = client.post(
        "/api/v1/payments/webhooks/sandbox",
        content=raw_wh,
        headers={"Content-Type": "application/json", "X-Sandbox-Signature": "deadbeef"},
    )
    assert bad_wh.status_code == 401

    good_sig = sign_sandbox_webhook(raw_wh)
    good_wh = client.post(
        "/api/v1/payments/webhooks/sandbox",
        content=raw_wh,
        headers={"Content-Type": "application/json", "X-Sandbox-Signature": good_sig},
    )
    assert good_wh.status_code == 200
    assert good_wh.json()["applied"] is True
    assert good_wh.json()["duplicate"] is False

    # Replay idempotente não reaplica efeitos
    dup_wh = client.post(
        "/api/v1/payments/webhooks/sandbox",
        content=raw_wh,
        headers={"Content-Type": "application/json", "X-Sandbox-Signature": good_sig},
    )
    assert dup_wh.status_code == 200
    assert dup_wh.json()["duplicate"] is True
    assert dup_wh.json()["applied"] is False

    # Antes de publicar, relógio do pacote NÃO iniciou
    sum_before = client.get("/api/v1/commercial/summary", headers=seller_headers).json()
    assert sum_before["publicationOrders"][0]["clockStarted"] is False

    # 2. Publicação consome ordem e inicia prazo na publicação
    draft_seller = _prepare_ready_draft(
        client, make_jwt("seller-a"), seller_veh, "Corolla Particular"
    )
    pub_res = client.post(
        "/api/v1/listings/publish",
        headers=seller_headers,
        json={
            "draftId": draft_seller,
            "packageCode": "sandbox_private_30d",
            "publicationOrderId": order_id,
            "idempotencyKey": "pub-order-1",
            "amountMinor": 14800000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Curitiba Sul",
            "city": "Curitiba",
            "description": "Corolla Hybrid particular preparado e publicado via pacote pago.",
            "acceptsExchange": True,
            "termsAccepted": True,
        },
    )
    assert pub_res.status_code == 201, pub_res.text
    listing_id = pub_res.json()["summary"]["id"]

    sum_after = client.get("/api/v1/commercial/summary", headers=seller_headers).json()
    assert sum_after["publicationOrders"][0]["status"] == "consumed"
    assert sum_after["publicationOrders"][0]["clockStarted"] is True

    # 3. Limiar privado e Mesa de Negócios (sem vazamento ao comprador, sem contraproposta)
    th_put = client.put(
        f"/api/v1/listings/{listing_id}/offer-threshold",
        headers=seller_headers,
        json={
            "offersEnabled": True,
            "minInterestingAmountMinor": 14500000,
            "currencyCode": "BRL",
        },
    )
    assert th_put.status_code == 200

    # Comprador NÃO pode ler limiar privado (403)
    th_idor = client.get(
        f"/api/v1/listings/{listing_id}/offer-threshold", headers=buyer_headers
    )
    assert th_idor.status_code == 403

    # Comprador sem identidade verificada NÃO pode enviar proposta formal (403)
    unverified_offer = client.post(
        "/api/v1/offers",
        headers=buyer_headers,
        json={
            "listingId": listing_id,
            "amountMinor": 14600000,
            "currencyCode": "BRL",
            "message": "Sem verificação pessoal ainda.",
        },
    )
    assert unverified_offer.status_code == 403

    # Verifica identidade pessoal do comprador via revisão admin antes da proposta formal
    _seed_user(db_path, "admin-rev", "adminrev@example.com", profile_type="admin")
    admin_headers = {"Authorization": f"Bearer {make_jwt('admin-rev')}"}
    sub_id = client.post(
        "/api/v1/verifications/identity/submit",
        headers=buyer_headers,
        json={
            "documentKind": "government_id_front",
            "documentNumberMasked": "***.456.789-**",
            "storageKey": "private/verif/buyer-b.png",
        },
    )
    assert sub_id.status_code == 201
    rev_id = client.post(
        f"/api/v1/admin/verifications/{sub_id.json()['id']}/review",
        headers=admin_headers,
        json={"decision": "approved", "reason": "Documento pessoal conferido"},
    )
    assert rev_id.status_code == 200

    offer_res = client.post(
        "/api/v1/offers",
        headers=buyer_headers,
        json={
            "listingId": listing_id,
            "amountMinor": 14600000,
            "currencyCode": "BRL",
            "message": "Pagamento à vista fora da plataforma.",
        },
    )
    assert offer_res.status_code == 201
    offer_data = offer_res.json()
    assert "metPrivateThreshold" not in offer_data
    assert "minInterestingAmountMinor" not in offer_data
    offer_id = offer_data["id"]

    # Vendedor vê metPrivateThreshold=True e recebe notificação
    seller_offers = client.get("/api/v1/offers/received", headers=seller_headers).json()
    assert seller_offers["metrics"]["thresholdMetCount"] == 1
    assert seller_offers["items"][0]["metPrivateThreshold"] is True

    # Sem contraproposta/aceite automático — status fora de viewed/archived falha com 422
    bad_status = client.patch(
        f"/api/v1/offers/{offer_id}",
        headers=seller_headers,
        json={"status": "counter_offer"},
    )
    assert bad_status.status_code == 422

    arch_res = client.patch(
        f"/api/v1/offers/{offer_id}",
        headers=seller_headers,
        json={"status": "archived"},
    )
    assert arch_res.status_code == 200
    assert arch_res.json()["status"] == "archived"

    # 4. Permutas + IDOR em veículo alheio + B2B restrito a dealer
    idor_ex = client.post(
        "/api/v1/exchanges/proposals",
        headers=buyer_headers,
        json={
            "targetListingId": listing_id,
            "offeredVehicleId": dealer_veh,
            "offeredSummary": "Tentativa IDOR usando veículo de loja",
        },
    )
    assert idor_ex.status_code == 403

    ok_ex = client.post(
        "/api/v1/exchanges/proposals",
        headers=buyer_headers,
        json={
            "targetListingId": listing_id,
            "offeredVehicleId": buyer_veh,
            "offeredSummary": "Corolla Cross 2022 + volta em dinheiro",
            "estimatedValueMinor": 13200000,
            "cashDifferenceMinor": 1600000,
            "currencyCode": "BRL",
        },
    )
    assert ok_ex.status_code == 201

    # Comprador e particular não acessam rede B2B de lojas
    assert client.get("/api/v1/exchanges/b2b", headers=buyer_headers).status_code == 403
    assert client.get("/api/v1/exchanges/b2b", headers=seller_headers).status_code == 403

    draft_dealer = _prepare_ready_draft(client, make_jwt("dealer-c"), dealer_veh, "Corolla Loja")
    pub_dealer = client.post(
        "/api/v1/listings/publish",
        headers=dealer_headers,
        json={
            "draftId": draft_dealer,
            "packageCode": "sandbox_dealer_modular",
            "idempotencyKey": "pub-dealer-1",
            "amountMinor": 15200000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Unidade de estoque de concessionária com histórico verificado.",
            "acceptsExchange": True,
            "termsAccepted": True,
        },
    )
    assert pub_dealer.status_code == 201
    dealer_listing_id = pub_dealer.json()["summary"]["id"]

    b2b_put = client.put(
        f"/api/v1/exchanges/b2b/{dealer_listing_id}",
        headers=dealer_headers,
        json={"enabledForB2b": True, "wholesaleNotes": "Repasse B2B entre lojas."},
    )
    assert b2b_put.status_code == 200
    assert len(client.get("/api/v1/exchanges/b2b", headers=dealer_headers).json()) == 1

    # Loja própria pública nunca simula verificado quando unverified
    store_res = client.get("/api/v1/dealers/org-dealer-curitiba")
    assert store_res.status_code == 200
    assert store_res.json()["verifiedBadgeVisible"] is False

    # 5. Chat incremental + IDOR + WhatsApp + denúncia de abuso
    conv_res = client.post(
        "/api/v1/conversations",
        headers=buyer_headers,
        json={"listingId": listing_id, "initialMessage": "O carro tem histórico de revisões?"},
    )
    assert conv_res.status_code == 201
    conv_id = conv_res.json()["id"]

    # Terceiro não participa da conversa -> 403
    assert (
        client.get(f"/api/v1/conversations/{conv_id}/messages", headers=dealer_headers).status_code
        == 403
    )

    msgs1 = client.get(
        f"/api/v1/conversations/{conv_id}/messages", headers=seller_headers
    ).json()
    assert len(msgs1) == 1
    first_ts = msgs1[0]["createdAt"]

    reply = client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=seller_headers,
        json={"body": "Sim, revisões registradas em concessionária."},
    )
    assert reply.status_code == 201

    inc_msgs = client.get(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=buyer_headers,
        params={"after": first_ts},
    ).json()
    assert len(inc_msgs) == 1
    assert "revisões registradas" in inc_msgs[0]["body"]

    wa_res = client.post(
        f"/api/v1/listings/{listing_id}/whatsapp-click", headers=buyer_headers
    )
    assert wa_res.status_code == 200
    assert wa_res.json()["logged"] is True
    assert wa_res.json()["whatsappUrl"].startswith("https://wa.me/")

    rep_res = client.post(
        f"/api/v1/conversations/{conv_id}/report",
        headers=buyer_headers,
        json={"reason": "Tentativa de fraude externa."},
    )
    assert rep_res.status_code == 200
    assert rep_res.json()["status"] == "blocked"

    # 6. Assinatura PRO (anúncios ilimitados, créditos IA finitos) e bloqueio ao vencer
    sub_checkout = client.post(
        "/api/v1/payments/sandbox/checkout",
        headers=pro_headers,
        json={
            "targetType": "subscription",
            "code": "pro_independent_monthly",
            "idempotencyKey": "sub-pro-1",
            "autoConfirmSandbox": True,
        },
    )
    assert sub_checkout.status_code == 201
    sub_id = sub_checkout.json()["targetId"]

    pro_summary = client.get("/api/v1/commercial/summary", headers=pro_headers).json()
    assert pro_summary["subscriptions"][0]["unlimitedListings"] is True
    assert pro_summary["availableCredits"] == 55  # 25 iniciais + 30 franquia mensal finita

    pro_pub = client.get("/api/v1/sellers/pro-d")
    assert pro_pub.status_code == 200
    assert pro_pub.json()["hasPhysicalStore"] is False

    # Simular vencimento bloqueia nova publicação até renovação
    exp_res = client.post(
        f"/api/v1/subscriptions/{sub_id}/simulate-expire", headers=pro_headers
    )
    assert exp_res.status_code == 200
    assert exp_res.json()["status"] == "expired"

    draft_pro = _prepare_ready_draft(client, make_jwt("pro-d"), pro_veh, "Corolla PRO")
    blocked_pub = client.post(
        "/api/v1/listings/publish",
        headers=pro_headers,
        json={
            "draftId": draft_pro,
            "packageCode": "sandbox_pro_unlimited",
            "idempotencyKey": "pub-pro-expired",
            "amountMinor": 14900000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Curitiba",
            "city": "Curitiba",
            "description": "Tentativa de publicação com assinatura vencida no sandbox.",
            "acceptsExchange": False,
            "termsAccepted": True,
        },
    )
    assert blocked_pub.status_code == 422
