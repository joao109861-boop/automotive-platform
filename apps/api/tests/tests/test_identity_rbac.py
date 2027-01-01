"""Testes de identidade, RBAC, isolamento multi-tenant (IDOR) e revogação de sessão."""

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

DRIZZLE_MIGRATION_DIR = MONOREPO_ROOT / "packages" / "database" / "migrations"


def _apply_all_migrations(db_path: Path) -> None:
    sql_files = sorted(DRIZZLE_MIGRATION_DIR.glob("*.sql"))
    assert sql_files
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


def _seed_user_and_session(
    db_path: Path, user_id: str, name: str, email: str, *, with_admin: bool = False
) -> None:
    now_ms = int(time.time() * 1000)
    expires_ms = now_ms + 3_600_000
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            """
            INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (user_id, name, email, 0, now_ms, now_ms),
        )
        conn.execute(
            """
            INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (f"sess-{user_id}", expires_ms, f"tok-{user_id}", now_ms, now_ms, user_id),
        )
        if with_admin:
            conn.execute(
                """
                INSERT INTO profiles (
                    id, user_id, profile_type, status, display_name,
                    country_code, preferred_locale, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"prof-admin-{user_id}",
                    user_id,
                    "admin",
                    "active",
                    name,
                    "BR",
                    "pt-BR",
                    now_iso,
                    now_iso,
                ),
            )
            conn.execute(
                """
                INSERT INTO entitlements (
                    id, subject_type, subject_id, module_key, status, source, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"ent-admin-{user_id}",
                    "user",
                    user_id,
                    "platform_admin",
                    "active",
                    "admin_grant",
                    now_iso,
                    now_iso,
                ),
            )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture()
def identity_harness(tmp_path: Path):
    db_path = tmp_path / "identity.db"
    _apply_all_migrations(db_path)

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "identity-test-key"
    public_jwk["alg"] = "EdDSA"
    public_jwk["use"] = "sig"

    verifier = JWKSJwtVerifier(
        issuer="http://localhost:3000",
        audience="automotive-platform-api",
        static_jwks={"keys": [public_jwk]},
    )
    settings = Settings(
        TURSO_DATABASE_URL=f"file:{db_path.as_posix()}",
        AUTH_REQUIRE_ACTIVE_SESSION=True,
    )

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_jwt_verifier] = lambda: verifier

    def make_jwt(user_id: str) -> str:
        now = datetime.now(UTC)
        return jwt.encode(
            {
                "sub": user_id,
                "iss": "http://localhost:3000",
                "aud": "automotive-platform-api",
                "exp": now + timedelta(minutes=15),
            },
            private_key,
            algorithm="EdDSA",
            headers={"kid": "identity-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_progressive_onboarding_profiles_and_admin_privilege_guard(identity_harness) -> None:
    client, db_path, make_jwt = identity_harness
    _seed_user_and_session(db_path, "user-a", "Alice", "alice@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('user-a')}"}

    # First call provisions default buyer profile without demanding business fields
    me_res = client.get("/api/v1/identity/me", headers=headers)
    assert me_res.status_code == 200
    assert {p["profileType"] for p in me_res.json()["profiles"]} == {"buyer", "private_seller"}

    # Buyer area allowed; Dealer and Admin areas blocked
    assert client.get("/api/v1/areas/buyer/summary", headers=headers).status_code == 200
    assert client.get("/api/v1/areas/dealer/summary", headers=headers).status_code == 403
    assert client.get("/api/v1/areas/admin/summary", headers=headers).status_code == 403

    # Self-promotion to admin or spoofed header must be rejected
    spoof_res = client.post(
        "/api/v1/identity/profiles",
        headers={**headers, "X-Role": "admin"},
        json={"profileType": "admin", "countryCode": "BR", "preferredLocale": "pt-BR"},
    )
    assert spoof_res.status_code == 403
    assert client.get("/api/v1/admin/organizations", headers=headers).status_code == 403

    # Activating independent_pro works and unlocks its exclusive area
    pro_res = client.post(
        "/api/v1/identity/profiles",
        headers=headers,
        json={
            "profileType": "independent_pro",
            "countryCode": "PY",
            "preferredLocale": "es-PY",
            "regionLabel": "Asunción",
            "specialties": ["SUVs", "Pickups"],
        },
    )
    assert pro_res.status_code == 201
    assert client.get("/api/v1/areas/independent_pro/summary", headers=headers).status_code == 200


def test_multi_tenant_idor_isolation_and_dealer_verification_rules(identity_harness) -> None:
    client, db_path, make_jwt = identity_harness
    _seed_user_and_session(db_path, "user-a", "Alice", "alice@example.com")
    _seed_user_and_session(db_path, "user-b", "Bob", "bob@example.com")
    _seed_user_and_session(db_path, "user-admin", "Admin", "admin@example.com", with_admin=True)

    headers_a = {"Authorization": f"Bearer {make_jwt('user-a')}"}
    headers_b = {"Authorization": f"Bearer {make_jwt('user-b')}"}
    headers_admin = {"Authorization": f"Bearer {make_jwt('user-admin')}"}

    assert (
        client.post(
            "/api/v1/identity/profiles",
            headers=headers_a,
            json={"profileType": "dealer", "countryCode": "BR"},
        ).status_code
        == 201
    )

    # Create dealer org progressively without commercialAddress/legalName/taxId
    org_res = client.post(
        "/api/v1/organizations",
        headers=headers_a,
        json={"orgType": "dealer", "name": "Horizonte Motors", "countryCode": "BR"},
    )
    assert org_res.status_code == 201
    org_id = org_res.json()["id"]
    assert org_res.json()["verificationStatus"] == "unverified"

    # Org A owner creates Branch A1
    branch_res = client.post(
        f"/api/v1/organizations/{org_id}/branches",
        headers=headers_a,
        json={
            "name": "Matriz Curitiba",
            "countryCode": "BR",
            "city": "Curitiba",
            "isHeadquarters": True,
        },
    )
    assert branch_res.status_code == 201

    # IDOR checks: User B cannot read/update Org A, list/create branches, or list/add members
    assert client.get(f"/api/v1/organizations/{org_id}", headers=headers_b).status_code == 403
    assert (
        client.patch(
            f"/api/v1/organizations/{org_id}",
            headers=headers_b,
            json={"name": "Hacked Org"},
        ).status_code
        == 403
    )
    branches_idor = client.get(f"/api/v1/organizations/{org_id}/branches", headers=headers_b)
    assert branches_idor.status_code == 403
    assert (
        client.post(
            f"/api/v1/organizations/{org_id}/branches",
            headers=headers_b,
            json={"name": "Fake Branch", "countryCode": "BR", "city": "SP"},
        ).status_code
        == 403
    )
    members_idor = client.get(f"/api/v1/organizations/{org_id}/members", headers=headers_b)
    assert members_idor.status_code == 403

    # Admin cannot mark physical dealer verified before commercialAddress is provided
    verify_fail = client.post(
        f"/api/v1/admin/organizations/{org_id}/verification",
        headers=headers_admin,
        json={"verificationStatus": "verified", "reason": "Premature"},
    )
    assert verify_fail.status_code == 422

    # Owner supplies commercialAddress -> Admin verifies -> 200
    patch_res = client.patch(
        f"/api/v1/organizations/{org_id}",
        headers=headers_a,
        json={"commercialAddress": "Av. Batel 1500, Curitiba - PR", "taxId": "12.345.678/0001-90"},
    )
    assert patch_res.status_code == 200
    verify_ok = client.post(
        f"/api/v1/admin/organizations/{org_id}/verification",
        headers=headers_admin,
        json={"verificationStatus": "verified", "reason": "Docs checked"},
    )
    assert verify_ok.status_code == 200
    assert verify_ok.json()["verificationStatus"] == "verified"

    # Audit log recorded denied cross-tenant access attempts
    conn = libsql.connect(str(db_path))
    try:
        denied_count = conn.execute(
            "SELECT COUNT(*) FROM audit_logs WHERE actor_user_id = ? AND action = ?",
            ("user-b", "auth.access_denied"),
        ).fetchone()[0]
        assert denied_count >= 4
    finally:
        conn.close()


def test_session_revocation_rejects_jwt_after_logout(identity_harness) -> None:
    client, db_path, make_jwt = identity_harness
    _seed_user_and_session(db_path, "user-rev", "Carlos", "carlos@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('user-rev')}"}

    assert client.get("/api/v1/identity/me", headers=headers).status_code == 200

    # Simulate Better Auth sign-out removing session row
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("DELETE FROM session WHERE user_id = ?", ("user-rev",))
        conn.commit()
    finally:
        conn.close()

    revoked_res = client.get("/api/v1/identity/me", headers=headers)
    assert revoked_res.status_code == 401
    assert revoked_res.json()["detail"]["code"] == "session_revoked"


def test_admin_stepup_pin_lockout_and_user_management(identity_harness) -> None:
    client, db_path, make_jwt = identity_harness
    _seed_user_and_session(db_path, "admin-sec", "Admin", "admin.sec@example.com")
    _seed_user_and_session(db_path, "regular-u", "Maria", "maria@example.com")

    conn = libsql.connect(str(db_path))
    try:
        now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
        conn.execute(
            "INSERT INTO profiles (id, user_id, profile_type, status, display_name,"
            " country_code, preferred_locale, created_at, updated_at)"
            " VALUES ('prof-admin-sec', 'admin-sec', 'admin', 'active', 'Admin', 'BR', 'pt-BR',"
            " ?, ?)",
            (now_iso, now_iso),
        )
        conn.execute(
            "INSERT OR IGNORE INTO plans (code, name, target_profile_type, billing_cycle,"
            " amount_minor, currency_code, unlimited_listings, ai_credits_monthly_allowance,"
            " pricing_status, is_sandbox, is_active, created_at)"
            " VALUES ('dealer_pro_100', 'Loja Pro 100', 'dealer', 'monthly', 64900, 'BRL', 0,"
            " 120, 'sandbox_pending_commercial_approval', 1, 1, ?)",
            (now_iso,),
        )
        conn.commit()
    finally:
        conn.close()

    headers_admin = {"Authorization": f"Bearer {make_jwt('admin-sec')}"}
    headers_regular = {"Authorization": f"Bearer {make_jwt('regular-u')}"}

    # Non-admin blocked (403)
    assert client.get("/api/v1/admin/security/status", headers=headers_regular).status_code == 403
    assert client.get("/api/v1/admin/users", headers=headers_regular).status_code == 403

    # First access: no PIN yet, not elevated
    st = client.get("/api/v1/admin/security/status", headers=headers_admin)
    assert st.status_code == 200
    assert st.json()["hasPin"] is False
    assert st.json()["isElevated"] is False

    # Configure 4-digit PIN -> elevated immediately
    setup = client.post(
        "/api/v1/admin/security/pin/setup", headers=headers_admin, json={"pin": "2468"}
    )
    assert setup.status_code == 200
    assert setup.json()["hasPin"] is True
    assert setup.json()["isElevated"] is True

    # Lock session -> requires PIN again
    locked = client.post("/api/v1/admin/security/lock", headers=headers_admin)
    assert locked.status_code == 200
    assert locked.json()["isElevated"] is False

    # Unlock with correct PIN
    ok_pin = client.post(
        "/api/v1/admin/security/verify-pin", headers=headers_admin, json={"pin": "2468"}
    )
    assert ok_pin.status_code == 200
    assert ok_pin.json()["isElevated"] is True

    # Admin lists users, updates profile, assigns dealer_pro_100 plan, suspends and reactivates
    users = client.get("/api/v1/admin/users", headers=headers_admin, params={"q": "maria"}).json()
    assert len(users) == 1
    assert users[0]["id"] == "regular-u"

    prof_up = client.patch(
        "/api/v1/admin/users/regular-u/profiles",
        headers=headers_admin,
        json={"profileType": "dealer", "status": "active"},
    )
    assert prof_up.status_code == 200
    assert any(p["profileType"] == "dealer" for p in prof_up.json()["profiles"])

    plan_up = client.post(
        "/api/v1/admin/users/regular-u/plan",
        headers=headers_admin,
        json={"planCode": "dealer_pro_100", "durationDays": 30},
    )
    assert plan_up.status_code == 200
    assert plan_up.json()["activePlanCode"] == "dealer_pro_100"

    # Admin cannot self-suspend or self-revoke admin profile
    assert (
        client.post(
            "/api/v1/admin/users/admin-sec/suspend",
            headers=headers_admin,
            json={"suspended": True},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/v1/admin/users/admin-sec/profiles",
            headers=headers_admin,
            json={"profileType": "admin", "status": "revoked"},
        ).status_code
        == 422
    )

    susp = client.post(
        "/api/v1/admin/users/regular-u/suspend",
        headers=headers_admin,
        json={"suspended": True, "reason": "Teste auditoria"},
    )
    assert susp.status_code == 200
    assert susp.json()["isSuspended"] is True

    react = client.post(
        "/api/v1/admin/users/regular-u/suspend",
        headers=headers_admin,
        json={"suspended": False},
    )
    assert react.status_code == 200
    assert react.json()["isSuspended"] is False

    # 5 wrong PIN attempts lock out the PIN
    for _ in range(5):
        bad = client.post(
            "/api/v1/admin/security/verify-pin", headers=headers_admin, json={"pin": "0000"}
        )
        assert bad.status_code == 422
    after_lock = client.get("/api/v1/admin/security/status", headers=headers_admin).json()
    assert after_lock["failedAttempts"] == 5
    assert after_lock["lockedUntil"] is not None
