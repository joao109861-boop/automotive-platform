"""Testes do módulo Marketplace / AutoMarket (Etapa 06): publicação, busca/voz, TCO e comparador."""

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
from app.modules.marketplace.schemas import TcoCalculationRequest
from app.modules.marketplace.scoring import calculate_tco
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


def _seed_user_and_vehicle(
    db_path: Path, user_id: str, email: str, *, config_id: str | None = None
) -> str:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    veh_id = f"mkt-veh-{user_id}"
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT INTO user (id, name, email, email_verified, created_at, updated_at)"
            " VALUES (?, ?, ?, 0, ?, ?)",
            (user_id, f"Seller {user_id}", email, now_ms, now_ms),
        )
        conn.execute(
            "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (f"sess-{user_id}", now_ms + 3_600_000, f"tok-{user_id}", now_ms, now_ms, user_id),
        )
        conn.execute(
            "INSERT INTO profiles (id, user_id, profile_type, status, display_name,"
            " country_code, preferred_locale, created_at, updated_at)"
            " VALUES (?, ?, 'private_seller', 'active', 'Particular Demo', 'BR', 'pt-BR', ?, ?)",
            (f"prof-{user_id}", user_id, now_iso, now_iso),
        )
        conn.execute(
            "INSERT INTO vehicles (id, configuration_id, owner_user_id, organization_id,"
            " manufacture_year, model_year, origin_market_code, sale_country_code,"
            " steering_position, steering_conversion_status, exterior_color,"
            " current_odometer_km, status, created_at, updated_at)"
            " VALUES (?, ?, ?, NULL, 2023, 2023, 'BR', 'BR', 'LHD', 'original',"
            " 'Cinza Grafite', 24000, 'registered', ?, ?)",
            (veh_id, config_id, user_id, now_iso, now_iso),
        )
        conn.execute(
            "INSERT INTO vehicle_identifiers (id, vehicle_id, identifier_type, normalized_hash,"
            " masked_value, is_iso_standard, validation_status, created_at)"
            " VALUES (?, ?, 'chassis_non_standard', ?, 'MKT****999', 0, 'valid_non_standard', ?)",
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


@pytest.fixture()
def mkt_harness(tmp_path: Path):
    db_path = tmp_path / "marketplace.db"
    _apply_migrations(db_path)

    conn = libsql.connect(str(db_path))
    try:
        VehicleMasterRepository(conn).import_authorized_fixture()
    finally:
        conn.close()

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "mkt-test-key"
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
            headers={"kid": "mkt-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_tco_never_double_counts_purchase_price() -> None:
    tco = calculate_tco(
        TcoCalculationRequest(
            amountMinor=15000000,
            currencyCode="BRL",
            monthlyKm=1000,
            horizonMonths=12,
            consumptionKmlX10=100,
            fuelPriceMinorPerLiter=600,
            annualMaintenanceMinor=300000,
            annualInsuranceMinor=400000,
            annualTaxRateBps=300,
            annualDepreciationBps=800,
        )
    )
    assert tco.excludes_purchase_price_from_sum is True
    # 1200L*600=720000 + maint 300000 + ins 400000 + tax 450000 + depr 1200000 = 3070000
    assert tco.total_ownership_cost_minor == 3070000
    assert tco.total_ownership_cost_minor < tco.acquisition_reference_minor


def test_marketplace_controlled_publish_intent_search_compare_and_favorites(mkt_harness) -> None:
    client, db_path, make_jwt = mkt_harness
    veh_id = _seed_user_and_vehicle(
        db_path,
        "mkt-seller",
        "mktseller@example.com",
        config_id="cfg-toyota-corolla-br-2023-hybrid",
    )
    _seed_user_and_vehicle(db_path, "mkt-buyer", "mktbuyer@example.com")
    headers_seller = {"Authorization": f"Bearer {make_jwt('mkt-seller')}"}
    headers_buyer = {"Authorization": f"Bearer {make_jwt('mkt-buyer')}"}

    pkgs = client.get("/api/v1/marketplace/packages").json()
    assert len(pkgs) >= 3

    # 1. Cria rascunho e tenta publicar antes de aprovar mídia (bloqueado 422)
    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers_seller,
        json={"vehicleId": veh_id, "title": "Toyota Corolla Altis Hybrid 2023"},
    ).json()["id"]

    unready_pub = client.post(
        "/api/v1/listings/publish",
        headers=headers_seller,
        json={
            "draftId": draft_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "pub-unready-1",
            "amountMinor": 14800000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Zona Sul",
            "city": "São Paulo",
            "description": "Corolla híbrido flex completo com revisões registradas.",
            "acceptsExchange": True,
            "termsAccepted": True,
        },
    )
    assert unready_pub.status_code == 422

    # 2. Upload foto + gera showroom + aprova versões públicas
    raw_jpg = _build_vehicle_jpeg_with_exif()
    sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers_seller,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "corolla.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
        },
    ).json()
    asset = client.post(
        sess["uploadUrl"],
        headers=headers_seller,
        data={"uploadToken": sess["uploadToken"], "plateDetected": "true"},
        files={"file": ("corolla.jpg", raw_jpg, "image/jpeg")},
    ).json()
    priv_ver = next(v for v in asset["versions"] if v["versionKind"] == "original_private")
    anon_ver = next(
        v for v in asset["versions"] if v["versionKind"] == "public_original_anonymized"
    )
    job = client.post(
        "/api/v1/jobs",
        headers=headers_seller,
        json={
            "draftId": draft_id,
            "mediaAssetId": asset["id"],
            "jobType": "showroom_compose",
            "templateId": "tpl-neutral-studio",
            "idempotencyKey": "mkt-job-1",
        },
    ).json()
    run_res = client.post(f"/api/v1/jobs/{job['id']}/run", headers=headers_seller).json()
    showroom_ver_id = run_res["resultVersionId"]

    client.post(
        "/api/v1/media/approvals",
        headers=headers_seller,
        json={
            "draftId": draft_id,
            "mediaVersionIds": [anon_ver["id"], showroom_ver_id],
            "decision": "approved",
        },
    )

    # Outro usuário não pode publicar o rascunho alheio (IDOR 403)
    pub_payload = {
        "draftId": draft_id,
        "packageCode": "sandbox_private_30d",
        "idempotencyKey": "pub-corolla-1",
        "amountMinor": 14800000,
        "currencyCode": "BRL",
        "countryCode": "BR",
        "regionLabel": "Zona Sul",
        "city": "São Paulo",
        "description": "Corolla híbrido flex completo com placa ocultada no AutoStudio.",
        "acceptsExchange": True,
        "noDamagesDeclared": True,
        "frontTiresCondition": "50_pct",
        "rearTiresCondition": "75_pct",
        "termsAccepted": True,
    }
    assert (
        client.post("/api/v1/listings/publish", headers=headers_buyer, json=pub_payload).status_code
        == 403
    )

    # 3. Publicação idempotente por dono com pacote sandbox
    p1 = client.post("/api/v1/listings/publish", headers=headers_seller, json=pub_payload)
    p2 = client.post("/api/v1/listings/publish", headers=headers_seller, json=pub_payload)
    assert p1.status_code == 201
    assert p2.status_code == 201
    listing_id = p1.json()["summary"]["id"]
    assert p2.json()["summary"]["id"] == listing_id
    assert p1.json()["summary"]["approximateLocationOnly"] is True

    # Endpoint público serve versão aprovada (200) e BLOQUEIA original_private (403)
    assert client.get(f"/api/v1/marketplace/media/{showroom_ver_id}").status_code == 200
    assert client.get(f"/api/v1/marketplace/media/{priv_ver['id']}").status_code == 403

    # Detalhe público inclui metadados de identidade/selos do anunciante
    detail_res = client.get(f"/api/v1/marketplace/listings/{listing_id}")
    assert detail_res.status_code == 200
    detail_json = detail_res.json()
    assert detail_json["sellerDisplayName"] == "Particular Demo"
    assert detail_json["sellerLogoUrl"] is None
    assert detail_json["physicalStoreVerified"] is False
    assert detail_json["identityVerified"] is False
    assert detail_json["noDamagesDeclared"] is True
    assert detail_json["frontTiresCondition"] == "50_pct"
    assert detail_json["rearTiresCondition"] == "75_pct"

    # 4. Busca natural & voz (AI Gateway sandbox com paidCallBlocked=True)
    intent_res = client.post(
        "/api/v1/marketplace/search/intent",
        headers=headers_buyer,
        json={"query": "sedan híbrido no Brasil até 150 mil com permuta", "inputMode": "text"},
    )
    assert intent_res.status_code == 200
    body = intent_res.json()
    assert body["intent"]["paidCallBlocked"] is True
    assert body["intent"]["countryCode"] == "BR"
    assert body["intent"]["maxAmountMinor"] == 15000000
    assert len(body["listings"]) == 1
    assert body["listings"][0]["matchScore"]["eligible"] is True
    assert body["listings"][0]["matchScore"]["score"] >= 80

    voice_res = client.post(
        "/api/v1/ai/voice-intent",
        headers=headers_buyer,
        json={"query": "Toyota híbrido até 160 mil", "inputMode": "voice"},
    )
    assert voice_res.status_code == 200
    assert voice_res.json()["intent"]["paidCallBlocked"] is True

    # 5. Comparador misto (anúncio real vs configuração de catálogo)
    comp = client.post(
        "/api/v1/marketplace/compare",
        json={
            "items": [
                {"itemType": "listing", "itemId": listing_id},
                {
                    "itemType": "catalog_configuration",
                    "itemId": "cfg-gwm-haval-h6-br-2024-phev34",
                },
            ]
        },
    )
    assert comp.status_code == 200
    items = comp.json()["items"]
    assert items[0]["itemType"] == "listing"
    assert items[1]["itemType"] == "catalog_configuration"
    assert items[1]["amountMinor"] is None

    # 6. Favoritos e buscas salvas do comprador
    fav = client.post(
        "/api/v1/marketplace/favorites",
        headers=headers_buyer,
        json={"listingId": listing_id},
    )
    assert fav.status_code == 201
    assert len(client.get("/api/v1/marketplace/favorites", headers=headers_buyer).json()) == 1
    saved = client.post(
        "/api/v1/marketplace/saved-searches",
        headers=headers_buyer,
        json={
            "label": "Corolla Híbrido SP",
            "queryText": "sedan híbrido até 150 mil",
            "filters": {"countryCode": "BR", "acceptsExchange": True},
        },
    )
    assert saved.status_code == 201
    assert (
        client.delete(
            f"/api/v1/marketplace/favorites/{listing_id}", headers=headers_buyer
        ).status_code
        == 204
    )


def test_publish_blocked_without_vehicle_identifier_then_unlocked(mkt_harness) -> None:
    client, db_path, make_jwt = mkt_harness
    user_id = "seller-no-vin"
    _seed_user_and_vehicle(
        db_path, user_id, "seller.novin@example.com", config_id="cfg-toyota-corolla-br-2023-hybrid"
    )
    headers = {"Authorization": f"Bearer {make_jwt(user_id)}"}

    # Register a vehicle WITHOUT VIN/chassi
    veh_res = client.post(
        "/api/v1/vehicles",
        headers=headers,
        json={
            "configurationId": "cfg-toyota-corolla-br-2023-hybrid",
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "original",
            "exteriorColor": "Prata",
            "currentOdometerKm": 31000,
        },
    )
    assert veh_res.status_code == 201
    veh_id = veh_res.json()["id"]
    assert veh_res.json()["hasIdentifier"] is False

    # Create draft, upload photo, approve -> draft reaches 'ready'
    draft_res = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": "Corolla Sem VIN Inicial"},
    )
    assert draft_res.status_code == 201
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
    assert sess_res.status_code in (200, 201)
    sess = sess_res.json()
    upload = client.post(
        sess["uploadUrl"],
        headers=headers,
        data={"uploadToken": sess["uploadToken"], "plateDetected": "true"},
        files={"file": ("front.jpg", raw_jpg, "image/jpeg")},
    )
    assert upload.status_code in (200, 201)
    asset = upload.json()
    pending_ids = [
        v["id"]
        for v in asset["versions"]
        if v["versionKind"] != "original_private" and v["approvalStatus"] == "pending_approval"
    ]
    assert pending_ids
    approve = client.post(
        "/api/v1/media/approvals",
        headers=headers,
        json={"draftId": draft_id, "mediaVersionIds": pending_ids, "decision": "approved"},
    )
    assert approve.status_code == 200
    detail = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()
    assert detail["draft"]["status"] == "ready"

    pub_payload = {
        "draftId": draft_id,
        "packageCode": "sandbox_private_30d",
        "idempotencyKey": f"pub-novin-{draft_id}",
        "amountMinor": 14500000,
        "currencyCode": "BRL",
        "countryCode": "BR",
        "regionLabel": "Centro",
        "city": "São Paulo",
        "description": "Corolla pronto aguardando VIN para publicar.",
        "acceptsExchange": False,
        "termsAccepted": True,
    }

    # Blocked until VIN/chassi is registered
    blocked_pub = client.post("/api/v1/listings/publish", headers=headers, json=pub_payload)
    assert blocked_pub.status_code == 422

    # Register VIN/chassi via PATCH -> publish now succeeds
    ident_res = client.patch(
        f"/api/v1/vehicles/{veh_id}/identifier",
        headers=headers,
        json={"identifierType": "chassis_jdm", "identifierValue": "ZWE211-8899001"},
    )
    assert ident_res.status_code == 200
    assert ident_res.json()["hasIdentifier"] is True

    allowed_pub = client.post("/api/v1/listings/publish", headers=headers, json=pub_payload)
    assert allowed_pub.status_code in (200, 201)
