"""Testes do Marco 1 (Revisão 02): Visitante restrito, OTP sandbox, identidade pessoal,
quota de 1 anúncio gratuito, encerramento/venda, trade-in separado, simulador e eventos."""

from __future__ import annotations

import hashlib
import json
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
import libsql
import pytest
from cryptography.hazmat.primitives.asymmetric import ed25519
from fastapi.testclient import TestClient
from jwt.algorithms import OKPAlgorithm

from app.core.config import MONOREPO_ROOT, Settings, get_settings
from app.core.security import JWKSJwtVerifier, get_jwt_verifier
from app.main import create_app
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


def _seed_user_with_vehicles(
    db_path: Path, user_id: str, email: str, *, profile_type: str = "private_seller", count: int = 2
) -> list[str]:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    veh_ids: list[str] = []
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
            " country_code, preferred_locale, created_at, updated_at)"
            " VALUES (?, ?, ?, 'active', ?, 'BR', 'pt-BR', ?, ?)",
            (f"prof-{user_id}", user_id, profile_type, f"Nome {user_id}", now_iso, now_iso),
        )
        conn.execute(
            "INSERT OR IGNORE INTO markets (code, name, default_steering, unit_system)"
            " VALUES ('BR', 'Brasil', 'LHD', 'metric')"
        )
        for idx in range(count):
            vid = f"veh-{user_id}-{idx}"
            conn.execute(
                "INSERT INTO vehicles (id, configuration_id, owner_user_id, organization_id,"
                " manufacture_year, model_year, origin_market_code, sale_country_code,"
                " steering_position, steering_conversion_status, exterior_color,"
                " current_odometer_km, status, created_at, updated_at)"
                " VALUES (?, NULL, ?, NULL, 2022, 2023, 'BR', 'BR', 'LHD', 'original',"
                " 'Prata', 25000, 'registered', ?, ?)",
                (vid, user_id, now_iso, now_iso),
            )
            conn.execute(
                "INSERT INTO vehicle_identifiers (id, vehicle_id, identifier_type, normalized_hash,"
                " masked_value, is_iso_standard, validation_status, created_at)"
                " VALUES (?, ?, 'chassis_non_standard', ?, 'CAD****999',"
                " 0, 'valid_non_standard', ?)",
                (
                    f"vid-{vid}",
                    vid,
                    hashlib.sha256(vid.encode("utf-8")).hexdigest(),
                    now_iso,
                ),
            )
            veh_ids.append(vid)
        conn.commit()
    finally:
        conn.close()
    return veh_ids


def _prepare_ready_draft(
    client: TestClient, headers: dict[str, str], veh_id: str, title: str
) -> str:
    draft = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": title, "currencyCode": "BRL"},
    ).json()
    raw_jpg = _build_vehicle_jpeg_with_exif()
    sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft["id"],
            "captureStepCode": "front_left_34",
            "originalFilename": "front.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
        },
    ).json()
    up = client.post(
        sess["uploadUrl"],
        headers=headers,
        files={"file": ("front.jpg", raw_jpg, "image/jpeg")},
        data={"uploadToken": sess["uploadToken"], "plateDetected": "true"},
    ).json()
    anon_ver = next(v for v in up["versions"] if v["versionKind"] == "public_original_anonymized")
    client.post(
        "/api/v1/media/approvals",
        headers=headers,
        json={"draftId": draft["id"], "mediaVersionIds": [anon_ver["id"]], "decision": "approved"},
    )
    return str(draft["id"])


@pytest.fixture()
def marco1_harness(tmp_path: Path):
    db_path = tmp_path / "marco1.db"
    _apply_migrations(db_path)

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "marco1-key"
    public_jwk["alg"] = "EdDSA"
    public_jwk["use"] = "sig"

    verifier = JWKSJwtVerifier(
        issuer="http://localhost:3000",
        audience="automotive-platform-api",
        static_jwks={"keys": [public_jwk]},
    )
    settings = Settings(
        app_env="test",
        turso_database_url=f"file:{db_path.as_posix()}",
        turso_auth_token="",
        auth_issuer="http://localhost:3000",
        auth_audience="automotive-platform-api",
        auth_require_active_session=False,
        ai_paid_calls_enabled=False,
        notifications_test_mode=True,
        payments_test_mode=True,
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
            headers={"kid": "marco1-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_guest_restrictions_free_individual_quota_verifications_tradein_and_events(
    marco1_harness,
) -> None:
    client, db_path, make_jwt = marco1_harness

    seller_vehs = _seed_user_with_vehicles(
        db_path, "ind-seller", "seller.ind@example.com", profile_type="private_seller", count=2
    )
    _seed_user_with_vehicles(
        db_path, "ind-buyer", "buyer.ind@example.com", profile_type="buyer", count=1
    )
    _seed_user_with_vehicles(
        db_path, "adm-user", "adm@example.com", profile_type="admin", count=0
    )

    seller_headers = {"Authorization": f"Bearer {make_jwt('ind-seller')}"}
    buyer_headers = {"Authorization": f"Bearer {make_jwt('ind-buyer')}"}
    admin_headers = {"Authorization": f"Bearer {make_jwt('adm-user')}"}

    # 1. Particular publica 1º anúncio ativo GRATUITAMENTE (sem ordem paga)
    draft1 = _prepare_ready_draft(client, seller_headers, seller_vehs[0], "Civic Particular 1")
    pub1 = client.post(
        "/api/v1/listings/publish",
        headers=seller_headers,
        json={
            "draftId": draft1,
            "packageCode": "free_individual_active",
            "idempotencyKey": "m1-pub-1",
            "amountMinor": 12500000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Primeiro anúncio particular gratuito publicado sem custos.",
            "acceptsExchange": True,
            "termsAccepted": True,
        },
    )
    assert pub1.status_code == 201, pub1.text
    listing1_id = pub1.json()["summary"]["id"]

    # 2. Tentativa de 2º anúncio simultâneo SEM pacote pago é bloqueada (422)
    draft2 = _prepare_ready_draft(client, seller_headers, seller_vehs[1], "Civic Particular 2")
    pub2_blocked = client.post(
        "/api/v1/listings/publish",
        headers=seller_headers,
        json={
            "draftId": draft2,
            "packageCode": "free_individual_active",
            "idempotencyKey": "m1-pub-2-free",
            "amountMinor": 13500000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Batel",
            "city": "Curitiba",
            "description": "Tentativa de segundo anúncio simultâneo gratuito bloqueada.",
            "acceptsExchange": False,
            "termsAccepted": True,
        },
    )
    assert pub2_blocked.status_code == 422

    # 3. Veículo de troca separado NÃO consome quota de anúncio público
    ti_res = client.post(
        "/api/v1/trade-ins",
        headers=seller_headers,
        json={
            "title": "Fit EXL 2019 Troca",
            "makeModelSummary": "Honda Fit EXL",
            "modelYear": 2019,
            "odometerKm": 62000,
            "conditionNotes": "Único dono, revisões em dia",
            "estimatedValueMinor": 7600000,
            "currencyCode": "BRL",
        },
    )
    assert ti_res.status_code == 201
    assert ti_res.json()["consumesPublicListingQuota"] is False
    # Isolamento IDOR em trade-in
    assert (
        client.delete(
            f"/api/v1/trade-ins/{ti_res.json()['id']}", headers=buyer_headers
        ).status_code
        == 403
    )

    # 4. Restrições de Visitante (GUEST): bloqueia busca IA, voz, WhatsApp e financiamento (401)
    assert (
        client.post(
            "/api/v1/marketplace/search/intent",
            json={"query": "Civic em Curitiba", "inputMode": "text"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/ai/voice-intent",
            json={"query": "Civic", "inputMode": "voice"},
        ).status_code
        == 401
    )
    assert client.post(f"/api/v1/listings/{listing1_id}/whatsapp-click").status_code == 401
    assert (
        client.post(
            "/api/v1/marketplace/financing/simulate",
            json={"vehiclePriceMinor": 12500000, "downPaymentMinor": 2500000, "months": 48},
        ).status_code
        == 401
    )

    # Visitante: 3 itens bloqueado (403), 2 itens ok (200); logado até 6 itens ok (200)
    guest_3_cmp = client.post(
        "/api/v1/marketplace/compare",
        json={
            "items": [
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
            ]
        },
    )
    assert guest_3_cmp.status_code == 403
    assert guest_3_cmp.json()["detail"]["code"] == "guest_compare_limit"
    guest_2_cmp = client.post(
        "/api/v1/marketplace/compare",
        json={
            "items": [
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
            ]
        },
    )
    assert guest_2_cmp.status_code == 200
    auth_6_cmp = client.post(
        "/api/v1/marketplace/compare",
        headers=buyer_headers,
        json={
            "items": [
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
                {"itemType": "listing", "itemId": listing1_id},
            ]
        },
    )
    assert auth_6_cmp.status_code == 200

    # 5. Autenticado simula financiamento matemático e clica WhatsApp + registra evento view
    sim_res = client.post(
        "/api/v1/marketplace/financing/simulate",
        headers=buyer_headers,
        json={
            "listingId": listing1_id,
            "vehiclePriceMinor": 12500000,
            "downPaymentMinor": 2500000,
            "months": 48,
            "monthlyInterestRatePct": 1.49,
            "currencyCode": "BRL",
        },
    )
    assert sim_res.status_code == 200
    assert sim_res.json()["isPureMathSimulation"] is True
    assert sim_res.json()["financedAmountMinor"] == 10000000

    wa_res = client.post(f"/api/v1/listings/{listing1_id}/whatsapp-click", headers=buyer_headers)
    assert wa_res.status_code == 200
    assert wa_res.json()["logged"] is True

    # 6. OTP sandbox e-mail & telefone + rejeição de documento empresarial + identidade pessoal
    up_contact = client.put(
        "/api/v1/verifications/contact",
        headers=buyer_headers,
        json={"phoneE164": "+5541998887766", "city": "Curitiba", "countryCode": "BR"},
    )
    assert up_contact.status_code == 200
    otp_email = client.post(
        "/api/v1/verifications/otp/request",
        headers=buyer_headers,
        json={"channel": "email_otp"},
    )
    assert otp_email.status_code == 201
    code_e = otp_email.json()["sandboxCodePreview"]
    assert code_e is not None
    conf_e = client.post(
        "/api/v1/verifications/otp/confirm",
        headers=buyer_headers,
        json={"verificationId": otp_email.json()["id"], "code": code_e},
    )
    assert conf_e.status_code == 200

    # Documento empresarial rejeitado (422)
    biz_doc = client.post(
        "/api/v1/verifications/identity/submit",
        headers=buyer_headers,
        json={
            "documentKind": "cnpj_contrato_social",
            "documentNumberMasked": "12.345.678/0001-99",
            "storageKey": "private/cnpj.pdf",
        },
    )
    assert biz_doc.status_code == 422

    # Proposta formal bloqueada antes da aprovação da identidade pessoal (403)
    blocked_offer = client.post(
        "/api/v1/offers",
        headers=buyer_headers,
        json={"listingId": listing1_id, "amountMinor": 12000000, "currencyCode": "BRL"},
    )
    assert blocked_offer.status_code == 403

    id_sub = client.post(
        "/api/v1/verifications/identity/submit",
        headers=buyer_headers,
        json={
            "documentKind": "government_id_front",
            "documentNumberMasked": "***.111.222-**",
            "storageKey": "private/rg.png",
        },
    )
    assert id_sub.status_code == 201
    # Não-admin não pode revisar (403)
    assert (
        client.post(
            f"/api/v1/admin/verifications/{id_sub.json()['id']}/review",
            headers=buyer_headers,
            json={"decision": "approved"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/admin/verifications/{id_sub.json()['id']}/review",
            headers=admin_headers,
            json={"decision": "approved", "reason": "OK"},
        ).status_code
        == 200
    )

    ok_offer = client.post(
        "/api/v1/offers",
        headers=buyer_headers,
        json={"listingId": listing1_id, "amountMinor": 12000000, "currencyCode": "BRL"},
    )
    assert ok_offer.status_code == 201

    # 7. Encerrar 1º anúncio como vendido libera a quota gratuita mantendo histórico
    close_res = client.patch(
        f"/api/v1/marketplace/listings/{listing1_id}/status",
        headers=seller_headers,
        json={"status": "sold", "salePriceMinor": 12000000},
    )
    assert close_res.status_code == 200
    assert close_res.json()["status"] == "sold"

    my_listings = client.get("/api/v1/marketplace/my-listings", headers=seller_headers).json()
    assert my_listings["activePrivateCount"] == 0
    assert my_listings["freePrivateQuotaRemaining"] == 1
    assert len(my_listings["items"]) == 1

    pub2_free_now = client.post(
        "/api/v1/listings/publish",
        headers=seller_headers,
        json={
            "draftId": draft2,
            "packageCode": "free_individual_active",
            "idempotencyKey": "m1-pub-2-free-after-close",
            "amountMinor": 13500000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Batel",
            "city": "Curitiba",
            "description": "Segundo anúncio gratuito após encerrar o primeiro anúncio.",
            "acceptsExchange": False,
            "termsAccepted": True,
        },
    )
    assert pub2_free_now.status_code == 201, pub2_free_now.text

    # 8. Analytics do anúncio acessível apenas ao dono (403 comprador)
    assert (
        client.get(
            f"/api/v1/analytics/listings/{listing1_id}/summary", headers=buyer_headers
        ).status_code
        == 403
    )
    analytics = client.get(
        f"/api/v1/analytics/listings/{listing1_id}/summary", headers=seller_headers
    ).json()
    assert analytics["countsByType"]["whatsapp_click"] == 1
    assert analytics["countsByType"]["financing_simulated"] == 1
    assert analytics["countsByType"]["offer_submitted"] == 1
    assert analytics["countsByType"]["listing_closed"] == 1
