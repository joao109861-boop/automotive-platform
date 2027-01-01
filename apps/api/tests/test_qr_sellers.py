"""Testes de integração para QR Code, Compartilhamento, Equipe Comercial, WhatsApp e Métricas."""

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
from app.modules.autostudio.repository import AutoStudioRepository
from app.modules.identity.repository import IdentityRepository
from app.modules.vehicle_master.repository import VehicleMasterRepository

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
    profile_type: str = "buyer",
    name: str = "User Demo",
) -> None:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT INTO user (id, name, email, email_verified, created_at, updated_at) "
            "VALUES (?, ?, ?, 1, ?, ?)",
            (user_id, name, email, now_ms, now_ms),
        )
        conn.execute(
            "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (f"sess-{user_id}", now_ms + 3_600_000, f"tok-{user_id}", now_ms, now_ms, user_id),
        )
        conn.execute(
            "INSERT INTO profiles (id, user_id, profile_type, status, display_name, "
            "country_code, preferred_locale, created_at, updated_at) "
            "VALUES (?, ?, ?, 'active', ?, 'BR', 'pt-BR', ?, ?)",
            (f"prof-{user_id}-{profile_type}", user_id, profile_type, name, now_iso, now_iso),
        )
        conn.commit()
    finally:
        conn.close()


def _seed_dealer_org(
    db_path: Path,
    org_id: str,
    owner_user_id: str,
    branch_id: str,
    *,
    name: str = "Loja Prime Motors",
) -> None:
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT INTO organizations (id, slug, org_type, name, country_code, "
            "verification_status, commercial_whatsapp, created_by_user_id, created_at, updated_at) "
            "VALUES (?, ?, 'dealer', ?, 'BR', 'verified', '+5511900001111', ?, ?, ?)",
            (org_id, f"slug-{org_id}", name, owner_user_id, now_iso, now_iso),
        )
        conn.execute(
            "INSERT INTO branches (id, organization_id, name, country_code, city, "
            "commercial_whatsapp, status, is_headquarters, created_at, updated_at) "
            "VALUES (?, ?, 'Matriz Paulista', 'BR', 'São Paulo', '+5511900002222', "
            "'active', 1, ?, ?)",
            (branch_id, org_id, now_iso, now_iso),
        )
        conn.execute(
            "INSERT INTO memberships (id, organization_id, user_id, role_id, branch_id, "
            "status, created_at, updated_at) "
            "VALUES (?, ?, ?, 'owner', ?, 'active', ?, ?)",
            (f"mem-{org_id}-{owner_user_id}", org_id, owner_user_id, branch_id, now_iso, now_iso),
        )
        conn.commit()
    finally:
        conn.close()


def _seed_ready_draft(
    db_path: Path,
    *,
    vehicle_id: str,
    draft_id: str,
    owner_user_id: str,
    org_id: str | None,
    title: str,
) -> None:
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT INTO vehicles (id, configuration_id, owner_user_id, organization_id, "
            "manufacture_year, model_year, origin_market_code, sale_country_code, "
            "steering_position, steering_conversion_status, exterior_color, "
            "current_odometer_km, status, created_at, updated_at) "
            "VALUES (?, 'cfg-toyota-corolla-br-2023-hybrid', ?, ?, 2023, 2023, 'BR', 'BR', "
            "'LHD', 'original', 'Prata', 15000, 'registered', ?, ?)",
            (vehicle_id, owner_user_id, org_id, now_iso, now_iso),
        )
        conn.execute(
            "INSERT INTO vehicle_identifiers (id, vehicle_id, identifier_type, normalized_hash, "
            "masked_value, is_iso_standard, validation_status, created_at) "
            "VALUES (?, ?, 'chassis_non_standard', ?, 'QRS****999', 0, 'valid_non_standard', ?)",
            (
                f"vid-{vehicle_id}",
                vehicle_id,
                hashlib.sha256(vehicle_id.encode("utf-8")).hexdigest(),
                now_iso,
            ),
        )
        conn.execute(
            "INSERT INTO listing_drafts (id, vehicle_id, owner_user_id, organization_id, "
            "title, status, auto_saved_at, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, 'ready', ?, ?, ?)",
            (draft_id, vehicle_id, owner_user_id, org_id, title, now_iso, now_iso, now_iso),
        )
        asset_id = f"asset-{draft_id}"
        version_id = f"ver-{draft_id}"
        conn.execute(
            "INSERT INTO media_assets (id, draft_id, vehicle_id, owner_user_id, organization_id, "
            "capture_step_code, storage_scope, storage_backend, storage_key, original_filename, "
            "mime_type, byte_size, width_px, height_px, sha256_hash, exif_stripped, "
            "upload_status, moderation_status, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, 'front_left_34', 'private', 'db_blob', ?, 'car.jpg', "
            "'image/jpeg', 1200, 1280, 720, 'abc123', 1, 'uploaded', 'approved', ?, ?)",
            (
                asset_id,
                draft_id,
                vehicle_id,
                owner_user_id,
                org_id,
                f"priv/{asset_id}.jpg",
                now_iso,
                now_iso,
            ),
        )
        conn.execute(
            "INSERT INTO media_versions (id, media_asset_id, version_kind, storage_scope, "
            "storage_key, mime_type, byte_size, width_px, height_px, sha256_hash, "
            "is_virtual_environment, plate_anonymized, approval_status, created_at) "
            "VALUES (?, ?, 'public_showroom', 'public_approved', ?, 'image/jpeg', "
            "1200, 1280, 720, 'def456', 1, 1, 'approved', ?)",
            (version_id, asset_id, f"public/{version_id}.jpg", now_iso),
        )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture()
def qr_harness(tmp_path: Path):
    db_path = tmp_path / "qr_sellers.db"
    _apply_migrations(db_path)

    conn = libsql.connect(str(db_path))
    try:
        IdentityRepository(conn).ensure_rbac_seeds()
        VehicleMasterRepository(conn).import_authorized_fixture()
        AutoStudioRepository(conn).ensure_catalog_seeded()
    finally:
        conn.close()

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "qr-test-key"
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
            headers={"kid": "qr-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_qr_sellers_full_commercial_flow_and_security(qr_harness) -> None:
    client, db_path, make_jwt = qr_harness

    _seed_user(db_path, "dealer-owner", "owner@primemotors.test", profile_type="dealer", name="Ana")
    _seed_user(
        db_path, "other-owner", "other@rival.test", profile_type="dealer", name="Rival"
    )
    _seed_user(db_path, "buyer-1", "buyer1@test.local", profile_type="buyer", name="João Cliente")
    _seed_user(db_path, "admin-1", "admin@platform.test", profile_type="admin", name="Admin")
    _seed_user(
        db_path,
        "seller-account",
        "carlos.vendas@primemotors.test",
        profile_type="dealer",
        name="Carlos Vendas",
    )

    _seed_dealer_org(db_path, "org-prime", "dealer-owner", "br-prime-hq")
    _seed_dealer_org(db_path, "org-rival", "other-owner", "br-rival-hq", name="Rival Motors")

    owner_headers = {"Authorization": f"Bearer {make_jwt('dealer-owner')}"}
    rival_headers = {"Authorization": f"Bearer {make_jwt('other-owner')}"}
    buyer_headers = {"Authorization": f"Bearer {make_jwt('buyer-1')}"}
    admin_headers = {"Authorization": f"Bearer {make_jwt('admin-1')}"}

    # 1. Cadastro de vendedores sem conta vinculada + convite + isolamento multi-tenant
    s1_res = client.post(
        "/api/v1/organizations/org-prime/sellers",
        headers=owner_headers,
        json={
            "fullName": "Carlos Eduardo Mendes",
            "displayName": "Carlos Mendes",
            "email": "carlos.vendas@primemotors.test",
            "phoneCountryCode": "+55",
            "phone": "11988887777",
            "whatsapp": "+5511988887777",
            "branchId": "br-prime-hq",
            "jobTitle": "Consultor Sênior",
        },
    )
    assert s1_res.status_code == 201, s1_res.text
    s1 = s1_res.json()
    assert s1["whatsappE164"] == "+5511988887777"
    assert s1["invitationStatus"] == "not_invited"

    s2_res = client.post(
        "/api/v1/organizations/org-prime/sellers",
        headers=owner_headers,
        json={
            "fullName": "Mariana Costa",
            "displayName": "Mariana Substituta",
            "phoneCountryCode": "+55",
            "whatsapp": "+5511966665555",
            "branchId": "br-prime-hq",
        },
    )
    assert s2_res.status_code == 201
    s2 = s2_res.json()

    # Convite vincula automaticamente quando e-mail já existe em user
    inv_res = client.post(
        f"/api/v1/organizations/org-prime/sellers/{s1['id']}/invite",
        headers=owner_headers,
    )
    assert inv_res.status_code == 200
    assert inv_res.json()["linkedImmediately"] is True
    assert inv_res.json()["seller"]["invitationStatus"] == "linked"

    # Isolamento: outro lojista recebe 403
    idor_res = client.get("/api/v1/organizations/org-prime/sellers", headers=rival_headers)
    assert idor_res.status_code == 403

    # 2. Publicação de 2 veículos com geração automática de publicId + QR + Share Links
    _seed_ready_draft(
        db_path,
        vehicle_id="veh-p1",
        draft_id="draft-p1",
        owner_user_id="dealer-owner",
        org_id="org-prime",
        title="Toyota Corolla Altis Hybrid 2023",
    )
    _seed_ready_draft(
        db_path,
        vehicle_id="veh-p2",
        draft_id="draft-p2",
        owner_user_id="dealer-owner",
        org_id="org-prime",
        title="Toyota Corolla XEi 2023",
    )

    pub1 = client.post(
        "/api/v1/listings/publish",
        headers=owner_headers,
        json={
            "draftId": "draft-p1",
            "packageCode": "sandbox_dealer_modular",
            "idempotencyKey": "qr-pub-1",
            "amountMinor": 15490000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Bela Vista",
            "city": "São Paulo",
            "description": "Corolla Altis Hybrid impecável com todas revisões na loja.",
            "branchId": "br-prime-hq",
            "responsibleSellerId": s1["id"],
            "backupSellerId": s2["id"],
            "stockCode": "PM-101",
            "termsAccepted": True,
        },
    )
    assert pub1.status_code == 201, pub1.text
    lst1 = pub1.json()["summary"]
    assert lst1["publicId"].startswith("AF-")
    assert lst1["publicPath"] == f"/v/{lst1['publicId']}"
    assert lst1["qrTargetPath"].startswith(f"/v/{lst1['publicId']}?src=qr_vehicle&st=")
    assert lst1["responsibleSeller"]["id"] == s1["id"]
    assert "whatsappE164" not in lst1["responsibleSeller"]

    pub2 = client.post(
        "/api/v1/listings/publish",
        headers=owner_headers,
        json={
            "draftId": "draft-p2",
            "packageCode": "sandbox_dealer_modular",
            "idempotencyKey": "qr-pub-2",
            "amountMinor": 13990000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Bela Vista",
            "city": "São Paulo",
            "description": "Corolla XEi único dono pronto para entrega.",
            "branchId": "br-prime-hq",
            "responsibleSellerId": s1["id"],
            "stockCode": "PM-102",
            "termsAccepted": True,
        },
    )
    assert pub2.status_code == 201
    lst2 = pub2.json()["summary"]
    original_public_id = lst1["publicId"]
    original_qr_path = lst1["qrTargetPath"]

    # 3. Página pública via QR Code sem login: não expõe telefone e resolve corretamente
    pub_resolve = client.get(f"/api/v1/listings/public/{original_public_id}")
    assert pub_resolve.status_code == 200
    resolved_body = pub_resolve.json()
    assert resolved_body["available"] is True
    assert resolved_body["publicId"] == original_public_id
    assert len(resolved_body["similarStoreListings"]) >= 1
    assert "+5511988887777" not in json.dumps(resolved_body)

    # 4. Rastreamento por origem + filtro anti-bot + deduplicação 60s
    bot_ev = client.post(
        "/api/v1/qr-events/track",
        headers={"User-Agent": "Googlebot/2.1 (+http://www.google.com/bot.html)"},
        json={
            "publicId": original_public_id,
            "eventType": "view",
            "source": "qr_vehicle",
            "anonymousSessionId": "bot-sess-1",
        },
    )
    assert bot_ev.status_code == 201
    assert bot_ev.json()["botFiltered"] is True
    assert bot_ev.json()["recorded"] is False

    ev1 = client.post(
        "/api/v1/qr-events/track",
        headers={"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"},
        json={
            "publicId": original_public_id,
            "eventType": "view",
            "source": "qr_vehicle",
            "anonymousSessionId": "mobile-sess-1",
        },
    )
    assert ev1.status_code == 201
    assert ev1.json()["recorded"] is True
    assert ev1.json()["sellerIdAttributed"] == s1["id"]

    # Deduplicação dentro de 60s
    ev_dup = client.post(
        "/api/v1/qr-events/track",
        headers={"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"},
        json={
            "publicId": original_public_id,
            "eventType": "view",
            "source": "qr_vehicle",
            "anonymousSessionId": "mobile-sess-1",
        },
    )
    assert ev_dup.status_code == 201
    assert ev_dup.json()["deduplicated"] is True

    # 5. WhatsApp: visitante recebe 401; autenticado recebe link do responsável com contexto QR
    wa_guest = client.post(
        f"/api/v1/listings/{lst1['id']}/whatsapp-contact",
        json={"source": "qr_vehicle"},
    )
    assert wa_guest.status_code == 401

    wa_auth = client.post(
        f"/api/v1/listings/{lst1['id']}/whatsapp-contact",
        headers=buyer_headers,
        json={"source": "qr_vehicle", "anonymousSessionId": "mobile-sess-1", "locale": "pt-BR"},
    )
    assert wa_auth.status_code == 200
    wa_data = wa_auth.json()
    assert wa_data["available"] is True
    assert wa_data["fallbackLevel"] == "responsible_seller"
    assert "5511988887777" in wa_data["whatsappUrl"]
    assert "visita à loja" in wa_data["prefilledMessage"]
    assert wa_data["contactIntentOnly"] is True

    # Template configurável admin
    tpl_upd = client.put(
        "/api/v1/admin/whatsapp-templates/whatsapp_listing_contact",
        headers=admin_headers,
        json={
            "locale": "pt-BR",
            "bodyTemplate": (
                "Olá, [Nome do vendedor]! Interesse em [Marca] [Modelo] ([Código]). "
                "[Contexto da visita] [URL pública do anúncio]"
            ),
        },
    )
    assert tpl_upd.status_code == 200

    # 6. Alteração de preço e troca de vendedor preservam publicId e QR Code
    upd_comm = client.patch(
        f"/api/v1/listings/{lst1['id']}/commercial",
        headers=owner_headers,
        json={
            "amountMinor": 14990000,
            "responsibleSellerId": s2["id"],
            "changeReason": "Promoção de fim de semana",
        },
    )
    assert upd_comm.status_code == 200
    assert upd_comm.json()["publicId"] == original_public_id
    assert upd_comm.json()["qrTargetPath"] == original_qr_path
    assert upd_comm.json()["amountMinor"] == 14990000
    assert upd_comm.json()["responsibleSeller"]["id"] == s2["id"]

    # Histórico de atribuições preservado e eventos antigos mantêm s1 atribuído
    act_s1 = client.get(
        f"/api/v1/organizations/org-prime/sellers/{s1['id']}/activity",
        headers=owner_headers,
    )
    assert act_s1.status_code == 200
    assert len(act_s1.json()["assignmentHistory"]) >= 2

    # 7. Ausência / inativação de vendedor + fallback em cascata + alerta administrativo
    inact_s2 = client.patch(
        f"/api/v1/organizations/org-prime/sellers/{s2['id']}",
        headers=owner_headers,
        json={"status": "inactive"},
    )
    assert inact_s2.status_code == 200
    assert inact_s2.json()["terminatedAt"] is not None

    # Agora lst1 tem s2 inativo e nenhum substituto ativo -> deve cair para branch_whatsapp
    wa_fb = client.post(
        f"/api/v1/listings/{lst1['id']}/whatsapp-contact",
        headers=buyer_headers,
        json={"source": "direct"},
    )
    assert wa_fb.status_code == 200
    assert wa_fb.json()["fallbackLevel"] == "branch_whatsapp"
    assert "5511900002222" in wa_fb.json()["whatsappUrl"]
    assert "5511966665555" not in wa_fb.json()["whatsappUrl"]  # Nunca vendedor desligado

    # Inativar s1 e limpar WhatsApp da loja/filial para testar alerta administrativo
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("UPDATE organizations SET commercial_whatsapp = NULL WHERE id = 'org-prime'")
        conn.execute("UPDATE branches SET commercial_whatsapp = NULL WHERE id = 'br-prime-hq'")
        conn.commit()
    finally:
        conn.close()

    wa_unavail = client.post(
        f"/api/v1/listings/{lst1['id']}/whatsapp-contact",
        headers=buyer_headers,
        json={"source": "direct"},
    )
    assert wa_unavail.status_code == 200
    assert wa_unavail.json()["available"] is False
    assert wa_unavail.json()["fallbackLevel"] == "unavailable"
    assert wa_unavail.json()["adminAlertCreated"] is True

    # Transferência em lote dos veículos de s2 para s1
    tr_res = client.post(
        f"/api/v1/organizations/org-prime/sellers/{s2['id']}/transfer-vehicles",
        headers=owner_headers,
        json={"targetSellerId": s1["id"], "reason": "Desligamento"},
    )
    assert tr_res.status_code == 200
    assert tr_res.json()["transferredCount"] == 1
    assert tr_res.json()["publicUrlsPreserved"] is True

    # 8. Impressão em lote e indicador administrativo de ficha
    batch_res = client.post(
        "/api/v1/organizations/org-prime/listings/sheets-batch",
        headers=owner_headers,
        json={"listingIds": [lst1["id"], lst2["id"]], "formatCode": "sheet_a4"},
    )
    assert batch_res.status_code == 200
    assert len(batch_res.json()["items"]) == 2
    assert "não presume instalação" in batch_res.json()["administrativeNotice"]

    # 9. Métricas de veículo, vendedor e loja
    m_lst = client.get(f"/api/v1/qr-metrics/listings/{lst1['id']}", headers=owner_headers)
    assert m_lst.status_code == 200
    assert m_lst.json()["qrViews"] == 1  # bot filtrado e dup deduplicada
    assert m_lst.json()["whatsappClicks"] >= 2

    m_store = client.get("/api/v1/qr-metrics/organizations/org-prime/store", headers=owner_headers)
    assert m_store.status_code == 200
    assert "não representa contagem exata" in m_store.json()["qrPhysicalDisclaimer"]

    # 10. Veículo vendido não gera erro genérico e sugere semelhantes da loja
    sold_upd = client.patch(
        f"/api/v1/listings/{lst1['id']}/commercial",
        headers=owner_headers,
        json={"status": "sold"},
    )
    assert sold_upd.status_code == 200

    sold_resolve = client.get(f"/api/v1/listings/public/{original_public_id}")
    assert sold_resolve.status_code == 200
    assert sold_resolve.json()["available"] is False
    assert sold_resolve.json()["availabilityState"] == "sold"
    assert len(sold_resolve.json()["similarStoreListings"]) == 1

    # 11. Agente IA Premium bloqueado sem entitlement e funcional com entitlement
    ai_denied = client.post(
        "/api/v1/qr-metrics/organizations/org-prime/ai-opportunities/scan",
        headers=owner_headers,
    )
    assert ai_denied.status_code == 403

    conn = libsql.connect(str(db_path))
    try:
        now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
        conn.execute(
            "INSERT INTO entitlements (id, subject_type, subject_id, module_key, "
            "status, source, created_at, updated_at) "
            "VALUES (?, 'organization', 'org-prime', 'daily_ai_opportunity_scan', "
            "'active', 'plan:prof_full_premium', ?, ?)",
            (str(uuid4()), now_iso, now_iso),
        )
        conn.commit()
    finally:
        conn.close()

    ai_ok = client.post(
        "/api/v1/qr-metrics/organizations/org-prime/ai-opportunities/scan?localDateKey=2026-12-12",
        headers=owner_headers,
    )
    assert ai_ok.status_code == 200
    assert ai_ok.json()["idempotentReplay"] is False
    assert len(ai_ok.json()["recommendations"]) >= 1
    assert ai_ok.json()["recommendations"][0]["requiresHumanApproval"] is True

    ai_replay = client.post(
        "/api/v1/qr-metrics/organizations/org-prime/ai-opportunities/scan?localDateKey=2026-12-12",
        headers=owner_headers,
    )
    assert ai_replay.status_code == 200
    assert ai_replay.json()["idempotentReplay"] is True
