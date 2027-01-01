"""Testes do módulo AutoTrade Intelligence (Fase 6)."""

from __future__ import annotations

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

from app.core.config import MONOREPO_ROOT, Settings, get_settings
from app.core.security import JWKSJwtVerifier, get_jwt_verifier
from app.main import create_app
from app.modules.plan_matrix.repository import PlanMatrixRepository
from app.modules.vehicle_master.normalization import validate_and_mask_identifier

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


def _seed_user(db_path: Path, user_id: str, email: str, profile_type: str = "dealer") -> None:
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
            INSERT INTO profiles (
                id, user_id, profile_type, status, display_name, created_at, updated_at
            )
            VALUES (?, ?, ?, 'active', ?, ?, ?)
            """,
            (f"prof-{user_id}-{profile_type}", user_id, profile_type, f"User {user_id}", now, now),
        )
        conn.commit()
    finally:
        conn.close()


def _make_harness(tmp_path: Path, *, paywall_enabled: bool = False):
    db_path = tmp_path / f"autotrade_{'pw' if paywall_enabled else 'free'}.db"
    _apply_migrations(db_path)

    priv_key = ed25519.Ed25519PrivateKey.generate()
    jwk_dict = OKPAlgorithm.to_jwk(priv_key.public_key(), as_dict=True)
    jwk_dict["kid"] = "at-test-key"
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
        VIN_HMAC_SECRET="autotrade-test-secret",
        AUTOTRADE_PAYWALL_ENABLED=paywall_enabled,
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
            headers={"kid": "at-test-key"},
        )

    return app, db_path, make_jwt, settings


@pytest.fixture()
def at_harness(tmp_path: Path):
    app, db_path, make_jwt, settings = _make_harness(tmp_path, paywall_enabled=False)
    with TestClient(app) as client:
        yield client, db_path, make_jwt, settings


def test_evaluate_exact_margin_math_and_crud_idor(at_harness) -> None:
    client, db_path, make_jwt, _ = at_harness
    _seed_user(db_path, "u-dealer-1", "dealer1@example.test", "dealer")
    _seed_user(db_path, "u-dealer-2", "dealer2@example.test", "dealer")
    h1 = {"Authorization": f"Bearer {make_jwt('u-dealer-1')}"}
    h2 = {"Authorization": f"Bearer {make_jwt('u-dealer-2')}"}

    resp = client.post(
        "/api/v1/autotrade/evaluate",
        headers=h1,
        json={
            "vehicleLabel": "Toyota Corolla XEi 2023",
            "purpose": "resale",
            "currencyCode": "BRL",
            "estimatedResaleMinor": 14000000,
            "acquisitionPriceMinor": 11800000,
            "preparationCostMinor": 600000,
            "additionalExpensesMinor": 200000,
            "expectedDaysToSell": 25,
            "saveEvaluation": True,
        },
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["saved"] is True
    assert body["accessMode"] == "free_beta"
    assert body["grossMarginMinor"] == 1600000
    assert body["netOperationalMarginMinor"] == 1400000
    assert body["verdict"] == "viable"
    eval_id = body["id"]
    assert eval_id

    # Dono vê na lista; terceiro não vê
    list1 = client.get("/api/v1/autotrade/evaluations", headers=h1)
    assert list1.status_code == 200
    assert any(item["id"] == eval_id for item in list1.json())

    list2 = client.get("/api/v1/autotrade/evaluations", headers=h2)
    assert list2.status_code == 200
    assert all(item["id"] != eval_id for item in list2.json())

    # Terceiro recebe 403 ao tentar excluir (IDOR)
    del_forbidden = client.delete(f"/api/v1/autotrade/evaluations/{eval_id}", headers=h2)
    assert del_forbidden.status_code == 403

    # Dono exclui com sucesso
    del_ok = client.delete(f"/api/v1/autotrade/evaluations/{eval_id}", headers=h1)
    assert del_ok.status_code == 200
    assert del_ok.json()["deleted"] is True


def test_evaluate_vin_lookup_no_pii_and_signals(
    at_harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    client, db_path, make_jwt, _ = at_harness
    monkeypatch.setenv("VIN_HMAC_SECRET", "autotrade-test-secret")
    _seed_user(db_path, "u-owner-priv", "secret-owner@example.test", "private_seller")
    _seed_user(db_path, "u-buyer-eval", "buyer@example.test", "dealer")

    vin = "9BRBLWHEXG0123456"
    validated = validate_and_mask_identifier(vin, "vin_iso17")
    now = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            """
            INSERT OR IGNORE INTO markets (code, name, default_steering, unit_system)
            VALUES ('BR', 'Brasil', 'left', 'metric')
            """
        )
        conn.execute(
            """
            INSERT INTO vehicles (
                id, owner_user_id, origin_market_code, sale_country_code, manufacture_year,
                model_year, steering_position, steering_conversion_status, status,
                created_at, updated_at
            ) VALUES (
                'veh-at-1', 'u-owner-priv', 'BR', 'BR', 2022, 2023,
                'left', 'none', 'active', ?, ?
            )
            """,
            (now, now),
        )
        conn.execute(
            """
            INSERT INTO vehicle_identifiers (
                id, vehicle_id, identifier_type, normalized_hash, hmac_digest,
                hmac_key_version, masked_value, is_iso_standard, validation_status,
                created_at
            ) VALUES (
                'vid-at-1', 'veh-at-1', 'vin_iso17', ?, ?, ?, ?, 1, 'valid', ?
            )
            """,
            (
                validated.normalized_hash,
                validated.hmac_digest,
                validated.hmac_key_version,
                validated.masked_value,
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO odometer_records (
                id, vehicle_id, recorded_by_user_id, reading_km, raw_value, original_unit,
                recorded_at, source_label, evidence_level, rollback_review_flagged,
                created_at
            ) VALUES (
                'odo-at-1', 'veh-at-1', 'u-owner-priv', 42000, 42000, 'km',
                ?, 'listing_draft', 'declared', 0, ?
            )
            """,
            (now, now),
        )
        conn.execute(
            """
            INSERT INTO search_events (
                id, query_text, filters_json, results_count, is_zero_results,
                search_mode, country_code, created_at
            ) VALUES ('se-at-1', 'corolla xei 2023', '{}', 4, 0, 'structured', 'BR', ?)
            """,
            (now,),
        )
        conn.commit()
    finally:
        conn.close()

    resp = client.post(
        "/api/v1/autotrade/evaluate",
        headers={"Authorization": f"Bearer {make_jwt('u-buyer-eval')}"},
        json={
            "identifierValue": vin,
            "identifierType": "vin_iso17",
            "vehicleLabel": "Toyota Corolla 2023",
            "estimatedResaleMinor": 14000000,
            "acquisitionPriceMinor": 11800000,
            "preparationCostMinor": 600000,
            "saveEvaluation": False,
        },
    )
    assert resp.status_code == 201, resp.text
    raw_text = resp.text
    assert "secret-owner@example.test" not in raw_text
    assert "u-owner-priv" not in raw_text
    assert vin not in raw_text

    body = resp.json()
    assert body["saved"] is False
    assert body["vehicleId"] == "veh-at-1"
    assert body["maskedIdentifier"] == validated.masked_value
    assert body["buyerDemand15dCount"] >= 1
    assert body["autoTrustScore"] is not None
    assert body["grossMarginMinor"] == 1600000


def test_paywall_gate_and_plan_matrix_keys(tmp_path: Path) -> None:
    app, db_path, make_jwt, _ = _make_harness(tmp_path, paywall_enabled=True)
    _seed_user(db_path, "u-free", "free@example.test", "private_seller")
    _seed_user(db_path, "u-pro", "pro@example.test", "dealer")
    _seed_user(db_path, "u-admin", "admin@example.test", "admin")

    # Seed plan matrix via repository (inclui autotrade_intelligence e autoreport_monthly_quota)
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        PlanMatrixRepository(conn).ensure_seeded()
        feat_keys = {
            str(r[0]) for r in conn.execute("SELECT key FROM features").fetchall()
        }
        assert "autotrade_intelligence" in feat_keys
        assert "autoreport_monthly_quota" in feat_keys

        now = datetime.now(UTC)
        exp = (now + timedelta(days=30)).isoformat().replace("+00:00", "Z")
        now_s = now.isoformat().replace("+00:00", "Z")
        conn.execute(
            """
            INSERT INTO subscriptions (
                id, user_id, plan_code, status, starts_at, expires_at,
                auto_renew, is_sandbox, created_at, updated_at
            ) VALUES ('sub-pro', 'u-pro', 'prof_plus', 'active', ?, ?, 0, 1, ?, ?)
            """,
            (now_s, exp, now_s, now_s),
        )
        conn.commit()
    finally:
        conn.close()

    payload = {
        "vehicleLabel": "Honda Civic 2022",
        "estimatedResaleMinor": 13000000,
        "acquisitionPriceMinor": 11000000,
        "preparationCostMinor": 500000,
        "saveEvaluation": False,
    }
    with TestClient(app) as client:
        r_free = client.post(
            "/api/v1/autotrade/evaluate",
            headers={"Authorization": f"Bearer {make_jwt('u-free')}"},
            json=payload,
        )
        assert r_free.status_code == 403

        r_pro = client.post(
            "/api/v1/autotrade/evaluate",
            headers={"Authorization": f"Bearer {make_jwt('u-pro')}"},
            json=payload,
        )
        assert r_pro.status_code == 201, r_pro.text
        assert r_pro.json()["accessMode"] == "plan_included"
        assert r_pro.json()["grossMarginMinor"] == 1500000

        r_admin = client.post(
            "/api/v1/autotrade/evaluate",
            headers={"Authorization": f"Bearer {make_jwt('u-admin')}"},
            json=payload,
        )
        assert r_admin.status_code == 201, r_admin.text
        assert r_admin.json()["accessMode"] == "admin_override"
