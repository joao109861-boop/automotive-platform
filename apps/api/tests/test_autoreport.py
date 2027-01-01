"""Testes do módulo AutoReport (Fase 4): disponibilidade, patrocínio, snapshot v1, IDOR e PDF."""

from __future__ import annotations

import io
import sqlite3
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
import libsql
import pytest
from cryptography.hazmat.primitives.asymmetric import ed25519
from fastapi.testclient import TestClient
from jwt.algorithms import OKPAlgorithm
from PIL import Image

from app.core.config import MONOREPO_ROOT, Settings, get_settings
from app.core.security import JWKSJwtVerifier, get_jwt_verifier
from app.main import create_app
from app.modules.autoreport.repository import reset_rate_limit_cache

DRIZZLE_MIGRATION_DIR = MONOREPO_ROOT / "packages" / "database" / "migrations"


def _apply_migrations(db_path: Path) -> None:
    sql_files = sorted(DRIZZLE_MIGRATION_DIR.glob("*.sql"))
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        for sql_file in sql_files:
            content = sql_file.read_text(encoding="utf-8")
            for stmt in content.split("--> statement-breakpoint"):
                cleaned = stmt.strip()
                if cleaned:
                    conn.execute(cleaned)
        conn.commit()
    finally:
        conn.close()


def _seed_user(db_path: Path, user_id: str, email: str, profile_type: str = "buyer") -> None:
    now = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            """
            INSERT OR IGNORE INTO user (id, name, email, email_verified, created_at, updated_at)
            VALUES (?, ?, ?, 1, ?, ?)
            """,
            (user_id, f"User {user_id}", email, now, now),
        )
        conn.execute(
            """
            INSERT OR IGNORE INTO profiles (
                id, user_id, profile_type, status, created_at, updated_at
            )
            VALUES (?, ?, ?, 'active', ?, ?)
            """,
            (f"prof-{user_id}-{profile_type}", user_id, profile_type, now, now),
        )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture()
def ar_harness(tmp_path: Path):
    reset_rate_limit_cache()
    db_path = tmp_path / "autoreport.db"
    _apply_migrations(db_path)

    priv_key = ed25519.Ed25519PrivateKey.generate()
    jwk_dict = OKPAlgorithm.to_jwk(priv_key.public_key(), as_dict=True)
    jwk_dict["kid"] = "ar-test-key"
    jwk_dict["alg"] = "EdDSA"
    jwk_dict["use"] = "sig"
    jwks_payload = {"keys": [jwk_dict]}

    settings = Settings(
        APP_ENV="test",
        TURSO_DATABASE_URL=f"file:{db_path.as_posix()}",
        TURSO_AUTH_TOKEN="",
        AUTH_ISSUER="http://localhost:3000",
        AUTH_AUDIENCE="automotive-platform-api",
        AUTH_JWKS_URL="http://localhost:3000/api/auth/jwks",
        AUTH_REQUIRE_ACTIVE_SESSION=False,
        VIN_HMAC_SECRET="autoreport-test-secret",
        AUTOREPORT_PAYWALL_ENABLED=False,
    )
    verifier = JWKSJwtVerifier(
        jwks_url=settings.auth_jwks_url,
        issuer=settings.auth_issuer,
        audience=settings.auth_audience,
        static_jwks=jwks_payload,
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_jwt_verifier] = lambda: verifier

    def make_jwt(user_id: str) -> str:
        now = int(time.time())
        return jwt.encode(
            {
                "sub": user_id,
                "sid": f"sess-{user_id}",
                "iss": settings.auth_issuer,
                "aud": settings.auth_audience,
                "iat": now,
                "exp": now + 3600,
            },
            priv_key,
            algorithm="EdDSA",
            headers={"kid": "ar-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt
    reset_rate_limit_cache()


def _create_eligible_sponsored_listing(
    client: TestClient,
    db_path: Path,
    make_jwt,
    *,
    seller_id: str,
    vin: str,
    max_reports: int | None = 1,
    mfg_year: int = 2023,
) -> tuple[str, str]:
    _seed_user(db_path, seller_id, f"{seller_id}@example.com", "private_seller")
    headers = {"Authorization": f"Bearer {make_jwt(seller_id)}"}
    draft = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={
            "title": "Toyota Corolla AutoReport",
            "manufactureYear": mfg_year,
            "modelYear": mfg_year,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "currentOdometerKm": 35000,
            "odometerUnit": "km",
        },
    )
    assert draft.status_code == 201, draft.text
    draft_id = draft.json()["id"]
    vehicle_id = draft.json()["vehicleId"]

    img = Image.new("RGB", (240, 160), color=(45, 50, 58))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_png = buf.getvalue()

    sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "front.png",
            "mimeType": "image/png",
            "expectedByteSize": len(raw_png),
        },
    ).json()
    assert (
        client.post(
            sess["uploadUrl"],
            headers=headers,
            data={"uploadToken": sess["uploadToken"], "autoApprove": "true"},
            files={"file": ("front.png", raw_png, "image/png")},
        ).status_code
        == 200
    )

    assert (
        client.post(
            f"/api/v1/autostudio/drafts/{draft_id}/resolve-identity",
            headers=headers,
            json={"identifierType": "vin_iso17", "identifierValue": vin},
        ).status_code
        == 200
    )

    pub = client.post(
        "/api/v1/listings/publish",
        headers=headers,
        json={
            "draftId": draft_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": f"ar-pub-{seller_id}-{vin}",
            "amountMinor": 14500000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Corolla completo para teste do AutoReport.",
            "termsAccepted": True,
            "reportSponsorshipEnabled": True,
            "reportSponsorshipMaxReports": max_reports,
        },
    )
    assert pub.status_code == 201, pub.text
    listing_id = pub.json()["summary"]["id"]

    # Garante conteúdo mínimo (A8): adiciona 2ª leitura de odômetro
    now = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    earlier = (datetime.now(UTC) - timedelta(days=120)).isoformat().replace("+00:00", "Z")
    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            """
            INSERT INTO odometer_records (
                id, vehicle_id, recorded_by_user_id, reading_km, recorded_at,
                evidence_level, source_label, rollback_review_flagged, created_at
            ) VALUES (?, ?, ?, 29000, ?, 'documented', 'Revisao', 0, ?)
            """,
            (f"odo-prev-{vehicle_id}", vehicle_id, seller_id, earlier, now),
        )
        conn.commit()
    finally:
        conn.close()
    return listing_id, vehicle_id


def test_autoreport_availability_sponsorship_cap_frozen_pdf_and_idor(ar_harness) -> None:
    """Testa disponibilidade sem vazamento, teto de patrocínio, snapshot v1, PDF e IDOR."""
    client, db_path, make_jwt = ar_harness
    vin = "9BRBLWHE0N0555666"
    listing_id, vehicle_id = _create_eligible_sponsored_listing(
        client, db_path, make_jwt, seller_id="ar-seller", vin=vin, max_reports=1
    )
    _seed_user(db_path, "ar-buyer-1", "buyer1@example.com", "buyer")
    _seed_user(db_path, "ar-buyer-2", "buyer2@example.com", "buyer")
    buyer1_h = {"Authorization": f"Bearer {make_jwt('ar-buyer-1')}"}
    buyer2_h = {"Authorization": f"Bearer {make_jwt('ar-buyer-2')}"}

    # 1. Consulta pública de VIN inexistente não vaza nem cobra
    missing = client.post(
        "/api/v1/autoreport/availability",
        json={"identifierType": "vin_iso17", "identifierValue": "9BRBLWHE0N0000000"},
    )
    assert missing.status_code == 200
    assert missing.json()["available"] is False
    assert missing.json()["eligibilityStatus"] == "not_found"

    # 2. Consulta pública de VIN elegível não vaza dados históricos
    avail = client.post(
        "/api/v1/autoreport/availability",
        json={"identifierType": "vin_iso17", "identifierValue": vin},
    )
    assert avail.status_code == 200
    ab = avail.json()
    assert ab["available"] is True
    assert ab["sponsoredBySeller"] is True
    assert ab["sponsorshipRemaining"] == 1
    assert "odometerRecords" not in ab
    assert "photoHistory" not in ab

    # 3. 1º comprador emite -> consome cota patrocinada ('sponsored_by_seller')
    g1 = client.post(
        "/api/v1/autoreport/generate",
        headers=buyer1_h,
        json={"listingId": listing_id, "idempotencyKey": "ar-b1-1"},
    )
    assert g1.status_code == 201, g1.text
    r1 = g1.json()
    assert r1["sponsoredBySeller"] is True
    assert r1["accessType"] == "sponsored_by_seller"
    assert r1["pdfAvailable"] is True
    report_id = r1["id"]
    auth_token = r1["authenticityToken"]

    # Idempotência: mesma chave retorna o mesmo relatório
    g1_dup = client.post(
        "/api/v1/autoreport/generate",
        headers=buyer1_h,
        json={"listingId": listing_id, "idempotencyKey": "ar-b1-1"},
    )
    assert g1_dup.status_code == 201
    assert g1_dup.json()["id"] == report_id

    # 4. 2º comprador emite -> teto=1 esgotado, faz fallback para free_beta (paywall=false)
    g2 = client.post(
        "/api/v1/autoreport/generate",
        headers=buyer2_h,
        json={"listingId": listing_id},
    )
    assert g2.status_code == 201, g2.text
    assert g2.json()["sponsoredBySeller"] is False
    assert g2.json()["accessType"] == "free_beta"

    # 5. Biblioteca do comprador 1 lista o relatório
    lib = client.get("/api/v1/autoreport/my-reports", headers=buyer1_h)
    assert lib.status_code == 200
    assert any(item["id"] == report_id for item in lib.json())

    # 6. Download de PDF A4 válido
    pdf_res = client.get(f"/api/v1/autoreport/reports/{report_id}/pdf", headers=buyer1_h)
    assert pdf_res.status_code == 200
    assert pdf_res.headers.get("content-type", "").startswith("application/pdf")
    assert pdf_res.headers.get("x-content-type-options") == "nosniff"
    assert pdf_res.content.startswith(b"%PDF-")

    # 7. Isolamento IDOR: comprador 2 não acessa relatório nem PDF do comprador 1
    assert (
        client.get(f"/api/v1/autoreport/reports/{report_id}", headers=buyer2_h).status_code == 403
    )
    assert (
        client.get(f"/api/v1/autoreport/reports/{report_id}/pdf", headers=buyer2_h).status_code
        == 403
    )

    # 8. Verificação pública de autenticidade do token do PDF
    ver = client.get(f"/api/v1/autoreport/verify/{auth_token}")
    assert ver.status_code == 200
    assert ver.json()["valid"] is True
    assert ver.json()["reportCode"] == r1["reportCode"]

    # 9. Novo evento posterior à data de corte sinaliza hasNewerEvents sem mutar v1
    future_iso = (datetime.now(UTC) + timedelta(minutes=5)).isoformat().replace("+00:00", "Z")
    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            """
            INSERT INTO odometer_records (
                id, vehicle_id, recorded_by_user_id, reading_km, recorded_at,
                evidence_level, source_label, rollback_review_flagged, created_at
            ) VALUES ('odo-later', ?, 'ar-seller', 42000, ?, 'declared', 'Pos-corte', 0, ?)
            """,
            (vehicle_id, future_iso, future_iso),
        )
        conn.commit()
    finally:
        conn.close()

    r1_after = client.get(f"/api/v1/autoreport/reports/{report_id}", headers=buyer1_h)
    assert r1_after.status_code == 200
    assert r1_after.json()["hasNewerEvents"] is True
    assert r1_after.json()["newerEventsCount"] >= 1
    # Snapshot v1 permanece com as mesmas 2 leituras originais
    assert len(r1_after.json()["dataset"]["odometerRecords"]) == 2


def test_autoreport_rate_limit_blocks_enumeration(ar_harness) -> None:
    """Rate limit anti-enumeração retorna 429 após 20 consultas seguidas."""
    client, _db_path, _make_jwt = ar_harness
    statuses = []
    for _ in range(21):
        res = client.post(
            "/api/v1/autoreport/availability",
            headers={"x-forwarded-for": "198.51.100.10"},
            json={"identifierType": "vin_iso17", "identifierValue": "9BRBLWHE0N0000001"},
        )
        statuses.append(res.status_code)
    assert 429 in statuses


def test_deterministic_engines_odometer_autotrust_costs() -> None:
    """Valida regras dos motores determinísticos da Fase 5 (sem IA paga)."""
    from app.modules.autoreport.engines import (
        analyze_odometer_timeline,
        compute_autotrust_score,
        estimate_post_purchase_costs,
    )

    # 1. Divergência de odômetro (88.000 -> 64.000 km) sinaliza -24.000 km sem acusar fraude
    odo = analyze_odometer_timeline(
        [
            {"readingKm": 35000, "recordedAt": "2022-01-10T00:00:00Z", "evidenceLevel": "declared"},
            {"readingKm": 88000, "recordedAt": "2024-01-10T00:00:00Z", "evidenceLevel": "declared"},
            {"readingKm": 64000, "recordedAt": "2025-01-10T00:00:00Z", "evidenceLevel": "declared"},
        ]
    )
    assert odo["hasDivergence"] is True
    assert odo["divergences"][0]["dropKm"] == 24000
    assert "Divergência a esclarecer" in odo["divergences"][0]["message"]
    assert "fraude" not in odo["divergences"][0]["message"].lower()

    # 2. AutoTrust Score: < 2 dimensões -> insufficient_data sem número
    low_trust = compute_autotrust_score(
        vehicle_summary={"maskedIdentifier": "VIN/chassi pendente"},
        odometer_analysis={"points": [], "hasDivergence": False},
        photos=[],
        damages=[],
        maints=[],
        docs=[],
        inspections=[],
    )
    assert low_trust["status"] == "insufficient_data"
    assert low_trust["score"] is None

    # AutoTrust Score completo: pesos somam 100
    full_trust = compute_autotrust_score(
        vehicle_summary={
            "maskedIdentifier": "9BRBLW******1234",
            "manufactureYear": 2023,
            "vehicleLabel": "Toyota Corolla",
        },
        odometer_analysis={
            "points": [
                {"evidenceLevel": "documented"},
                {"evidenceLevel": "documented"},
                {"evidenceLevel": "documented"},
            ],
            "hasDivergence": False,
        },
        photos=[
            {"captureStepCode": f"step_{i}", "plateAnonymized": True} for i in range(5)
        ],
        damages=[{"isRepaired": True}],
        maints=[{"title": "Revisão 30k"}],
        docs=[{"documentCategory": "maintenance_receipt"}],
        inspections=[{"measurements": [{"componentKey": "paint"}]}],
    )
    assert full_trust["status"] == "calculated"
    assert sum(d["weight"] for d in full_trust["dimensions"]) == 100
    assert full_trust["score"] >= 75

    # 3. Previsão de custos: pneus at_limit -> urgência high em 6m; sem odômetro -> estimable=False
    no_odo_cost = estimate_post_purchase_costs(
        vehicle_summary={"manufactureYear": 2023, "saleCountryCode": "BR"},
        odometer_analysis={"latestKm": None, "estimatedAnnualKm": 12000},
        latest_snapshot=None,
        damages=[],
        maints=[],
        reference_year=2026,
    )
    assert no_odo_cost["estimable"] is False

    urgent_cost = estimate_post_purchase_costs(
        vehicle_summary={"manufactureYear": 2022, "saleCountryCode": "BR"},
        odometer_analysis={"latestKm": 55000, "estimatedAnnualKm": 15000},
        latest_snapshot={"frontTiresCondition": "at_limit", "rearTiresCondition": "50_pct"},
        damages=[{"isRepaired": False}],
        maints=[],
        reference_year=2026,
    )
    assert urgent_cost["estimable"] is True
    assert set(urgent_cost["horizons"].keys()) == {"6", "12", "24"}
    h6_items = urgent_cost["horizons"]["6"]["items"]
    assert any(i["key"] == "tires" and i["urgency"] == "high" for i in h6_items)
