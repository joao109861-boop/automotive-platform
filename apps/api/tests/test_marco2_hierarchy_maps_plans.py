"""Testes Marco 2: Hierarquia, RBAC customizável, Mapas/Verificação Física e Matriz de Planos."""

from __future__ import annotations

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


def _seed_user(
    db_path: Path, user_id: str, name: str, email: str, *, with_admin: bool = False
) -> None:
    now_ms = int(time.time() * 1000)
    expires_ms = now_ms + 3_600_000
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
            (f"sess-{user_id}", expires_ms, f"tok-{user_id}", now_ms, now_ms, user_id),
        )
        if with_admin:
            conn.execute(
                """
                INSERT INTO profiles (
                    id, user_id, profile_type, status, display_name,
                    country_code, preferred_locale, created_at, updated_at
                ) VALUES (?, ?, 'admin', 'active', ?, 'BR', 'pt-BR', ?, ?)
                """,
                (f"prof-admin-{user_id}", user_id, name, now_iso, now_iso),
            )
            conn.execute(
                """
                INSERT INTO entitlements (
                    id, subject_type, subject_id, module_key, status, source,
                    created_at, updated_at
                ) VALUES (?, 'user', ?, 'platform_admin', 'active', 'admin_grant', ?, ?)
                """,
                (f"ent-admin-{user_id}", user_id, now_iso, now_iso),
            )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture()
def marco2_harness(tmp_path: Path):
    db_path = tmp_path / "marco2.db"
    _apply_all_migrations(db_path)

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "marco2-test-key"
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
        NOTIFICATIONS_TEST_MODE=True,
        PAYMENTS_TEST_MODE=True,
    )

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_jwt_verifier] = lambda: verifier

    def make_headers(user_id: str) -> dict[str, str]:
        now = datetime.now(UTC)
        tok = jwt.encode(
            {
                "sub": user_id,
                "iss": "http://localhost:3000",
                "aud": "automotive-platform-api",
                "exp": now + timedelta(minutes=15),
            },
            private_key,
            algorithm="EdDSA",
            headers={"kid": "marco2-test-key"},
        )
        return {"Authorization": f"Bearer {tok}"}

    with TestClient(app) as client:
        yield client, db_path, make_headers


def _create_dealer_org(client: TestClient, headers: dict[str, str], name: str) -> tuple[str, str]:
    client.post(
        "/api/v1/identity/profiles",
        headers=headers,
        json={"profileType": "dealer", "countryCode": "BR", "preferredLocale": "pt-BR"},
    )
    org_res = client.post(
        "/api/v1/organizations",
        headers=headers,
        json={
            "orgType": "dealer",
            "name": name,
            "countryCode": "BR",
            "commercialAddress": "Av. Paulista, 1000 - São Paulo, BR",
        },
    )
    assert org_res.status_code == 201
    org_id = org_res.json()["id"]
    branch_res = client.post(
        f"/api/v1/organizations/{org_id}/branches",
        headers=headers,
        json={"name": "Matriz São Paulo", "city": "São Paulo", "countryCode": "BR"},
    )
    assert branch_res.status_code == 201
    branch_id = branch_res.json()["id"]
    return org_id, branch_id


def test_org_rbac_custom_roles_hierarchy_cycles_and_idor(marco2_harness) -> None:
    client, db_path, make_headers = marco2_harness
    _seed_user(db_path, "owner-1", "Owner", "owner@dealer.com")
    _seed_user(db_path, "admin-org", "OrgAdmin", "orgadmin@dealer.com")
    _seed_user(db_path, "seller-1", "Seller", "seller@dealer.com")
    _seed_user(db_path, "outsider", "Outsider", "outsider@other.com")

    h_owner = make_headers("owner-1")
    h_org_admin = make_headers("admin-org")
    h_seller = make_headers("seller-1")
    h_outsider = make_headers("outsider")

    org_id, branch_1 = _create_dealer_org(client, h_owner, "Loja Alpha")
    branch_2_res = client.post(
        f"/api/v1/organizations/{org_id}/branches",
        headers=h_owner,
        json={"name": "Filial Curitiba", "city": "Curitiba", "countryCode": "BR"},
    )
    assert branch_2_res.status_code == 201
    branch_2 = branch_2_res.json()["id"]

    # Cross-org / outsider IDOR check
    assert client.get(
        f"/api/v1/organizations/{org_id}/hierarchy/overview", headers=h_outsider
    ).status_code == 403

    overview = client.get(
        f"/api/v1/organizations/{org_id}/hierarchy/overview", headers=h_owner
    ).json()
    roles_by_code = {r["code"]: r for r in overview["roles"]}
    owner_mem_id = overview["actorMembershipId"]
    assert {"owner", "admin", "manager", "finance", "seller"}.issubset(roles_by_code.keys())

    # Protecting the last active owner
    last_owner_res = client.delete(
        f"/api/v1/organizations/{org_id}/hierarchy/members/{owner_mem_id}", headers=h_owner
    )
    assert last_owner_res.status_code == 422
    assert "last_owner_protected" in last_owner_res.json()["detail"]["message"]

    # Custom role + preview effective permissions
    preview_res = client.post(
        f"/api/v1/organizations/{org_id}/hierarchy/preview-effective-permissions",
        headers=h_owner,
        json={
            "roleIds": [roles_by_code["seller"]["id"]],
            "scopeType": "branch",
            "branchIds": [branch_2],
        },
    )
    assert preview_res.status_code == 200
    assert preview_res.json()["escalationBlocked"] is False
    assert "listings.publish" in preview_res.json()["permissions"]

    custom_role_res = client.post(
        f"/api/v1/organizations/{org_id}/roles",
        headers=h_owner,
        json={
            "code": "supervisor_regional",
            "name": "Supervisor Regional",
            "description": "Coordena leads e anúncios",
            "rankLevel": 65,
            "permissions": ["org.view", "leads.view", "leads.manage", "listings.manage_all"],
        },
    )
    assert custom_role_res.status_code == 201

    # Add OrgAdmin (does not have finance.manage) and Seller (reporting to OrgAdmin)
    add_admin_res = client.post(
        f"/api/v1/organizations/{org_id}/hierarchy/members",
        headers=h_owner,
        json={
            "email": "orgadmin@dealer.com",
            "orgRoleIds": [roles_by_code["admin"]["id"]],
            "scopeType": "organization",
            "supervisorMembershipId": owner_mem_id,
        },
    )
    assert add_admin_res.status_code == 201
    org_admin_mem_id = add_admin_res.json()["membershipId"]

    add_seller_res = client.post(
        f"/api/v1/organizations/{org_id}/hierarchy/members",
        headers=h_org_admin,
        json={
            "email": "seller@dealer.com",
            "orgRoleIds": [roles_by_code["seller"]["id"]],
            "scopeType": "branch",
            "branchIds": [branch_2],
            "supervisorMembershipId": org_admin_mem_id,
        },
    )
    assert add_seller_res.status_code == 201
    seller_mem_id = add_seller_res.json()["membershipId"]
    assert add_seller_res.json()["branchIds"] == [branch_2]

    # Privilege escalation blocked: OrgAdmin lacks finance.manage and cannot grant it
    esc_role_res = client.post(
        f"/api/v1/organizations/{org_id}/roles",
        headers=h_org_admin,
        json={
            "code": "fake_fin",
            "name": "Tentativa Financeiro",
            "permissions": ["org.view", "finance.manage"],
        },
    )
    assert esc_role_res.status_code == 403
    assert "privilege_escalation_blocked" in esc_role_res.json()["detail"]["message"]

    # Hierarchy self-reference and cycle detection (Owner -> Seller -> OrgAdmin -> Owner)
    self_ref_res = client.put(
        f"/api/v1/organizations/{org_id}/hierarchy/links",
        headers=h_owner,
        json={
            "subordinateMembershipId": seller_mem_id,
            "supervisorMembershipId": seller_mem_id,
        },
    )
    assert self_ref_res.status_code == 422

    cycle_res = client.put(
        f"/api/v1/organizations/{org_id}/hierarchy/links",
        headers=h_owner,
        json={
            "subordinateMembershipId": owner_mem_id,
            "supervisorMembershipId": seller_mem_id,
        },
    )
    assert cycle_res.status_code == 422
    assert "hierarchy_cycle_detected" in cycle_res.json()["detail"]["message"]

    # Changing supervision link does NOT change Seller RBAC permissions
    seller_perms_before = add_seller_res.json()["effectivePermissions"]
    unlink_res = client.put(
        f"/api/v1/organizations/{org_id}/hierarchy/links",
        headers=h_owner,
        json={"subordinateMembershipId": seller_mem_id, "supervisorMembershipId": owner_mem_id},
    )
    assert unlink_res.status_code == 200
    assert unlink_res.json()["effectivePermissions"] == seller_perms_before

    # Immediate revocation blocks subsequent access by seller
    assert client.get(
        f"/api/v1/organizations/{org_id}/hierarchy/overview", headers=h_seller
    ).status_code == 200
    rev_res = client.delete(
        f"/api/v1/organizations/{org_id}/hierarchy/members/{seller_mem_id}", headers=h_owner
    )
    assert rev_res.status_code == 200
    assert rev_res.json()["status"] == "revoked"
    assert client.get(
        f"/api/v1/organizations/{org_id}/hierarchy/overview", headers=h_seller
    ).status_code == 403

    # Audit trail contains Marco 2 actions
    logs = client.get(f"/api/v1/organizations/{org_id}/audit-logs", headers=h_owner).json()
    actions = {log["action"] for log in logs}
    assert {"org_role_created", "org_member_added", "org_member_revoked"}.issubset(actions)


def test_branch_maps_physical_verification_isolation_and_no_corp_docs(marco2_harness) -> None:
    client, db_path, make_headers = marco2_harness
    _seed_user(db_path, "dealer-owner", "Carlos", "carlos@motors.com")
    _seed_user(db_path, "pro-user", "Marcos Pro", "marcos@pro.com")
    _seed_user(db_path, "plat-admin", "Admin", "admin@platform.com", with_admin=True)

    h_owner = make_headers("dealer-owner")
    h_pro = make_headers("pro-user")
    h_admin = make_headers("plat-admin")

    # Geo endpoints work in sandbox mode without GEOAPIFY_API_KEY
    geo_res = client.get("/api/v1/geo/geocode?q=Curitiba&country=BR")
    assert geo_res.status_code == 200
    assert geo_res.json()[0]["city"] == "Curitiba"

    rev_geo = client.get("/api/v1/geo/reverse?lat=-25.4289&lng=-49.2671")
    assert rev_geo.status_code == 200
    assert rev_geo.json()["countryCode"] == "BR"

    # Independent PRO virtual storefront never has physical store badge
    assert client.post(
        "/api/v1/identity/profiles",
        headers=h_pro,
        json={"profileType": "independent_pro", "countryCode": "BR", "preferredLocale": "pt-BR"},
    ).status_code == 201
    pro_pub = client.get("/api/v1/sellers/pro-user")
    assert pro_pub.status_code == 200
    assert pro_pub.json()["hasPhysicalStore"] is False

    org_id, branch_1 = _create_dealer_org(client, h_owner, "Concessionária Sul")
    branch_2 = client.post(
        f"/api/v1/organizations/{org_id}/branches",
        headers=h_owner,
        json={"name": "Filial Campinas", "city": "Campinas", "countryCode": "BR"},
    ).json()["id"]

    # Pin confirmation is mandatory
    unconfirmed_res = client.put(
        f"/api/v1/organizations/{org_id}/branches/{branch_1}/location",
        headers=h_owner,
        json={
            "latitude": -23.5614,
            "longitude": -46.6558,
            "formattedAddress": "Av. Paulista, 1578 - São Paulo",
            "city": "São Paulo",
            "countryCode": "BR",
            "geocodeSource": "manual_pin",
            "pinConfirmed": False,
        },
    )
    assert unconfirmed_res.status_code == 422

    confirmed_res = client.put(
        f"/api/v1/organizations/{org_id}/branches/{branch_1}/location",
        headers=h_owner,
        json={
            "latitude": -23.5614,
            "longitude": -46.6558,
            "formattedAddress": "Av. Paulista, 1578 - São Paulo",
            "city": "São Paulo",
            "countryCode": "BR",
            "geocodeSource": "manual_pin",
            "pinConfirmed": True,
        },
    )
    assert confirmed_res.status_code == 200
    assert confirmed_res.json()["pinConfirmed"] is True

    # Pin alone does NOT satisfy physical verification
    pin_only_res = client.post(
        f"/api/v1/organizations/{org_id}/branches/{branch_1}/physical-verification",
        headers=h_owner,
        json={"notes": "Só o alfinete"},
    )
    assert pin_only_res.status_code == 422
    assert "physical_evidence_required" in pin_only_res.json()["detail"]["message"]

    # Corporate doc types are rejected
    corp_doc_res = client.post(
        f"/api/v1/organizations/{org_id}/branches/{branch_1}/physical-verification",
        headers=h_owner,
        json={"facadePhotoKey": "docs/cnpj-empresa.pdf", "documentKind": "cnpj"},
    )
    assert corp_doc_res.status_code == 422

    # Requires responsible personal identity verified
    no_id_res = client.post(
        f"/api/v1/organizations/{org_id}/branches/{branch_1}/physical-verification",
        headers=h_owner,
        json={"facadePhotoKey": "evidence/fachada-matriz.jpg"},
    )
    assert no_id_res.status_code == 422
    assert "responsible_identity_required" in no_id_res.json()["detail"]["message"]

    # Verify responsible personal identity via Marco 1 flow
    id_sub = client.post(
        "/api/v1/verifications/identity/submit",
        headers=h_owner,
        json={
            "documentKind": "government_id_front",
            "documentNumberMasked": "***.987.654-**",
            "storageKey": "private/id/carlos.png",
        },
    )
    assert id_sub.status_code == 201
    verif_id = id_sub.json()["id"]
    assert client.post(
        f"/api/v1/admin/verifications/{verif_id}/review",
        headers=h_admin,
        json={"decision": "approved", "reason": "OK"},
    ).status_code == 200

    # Now submit branch 1 physical verification -> succeeds
    phys_sub = client.post(
        f"/api/v1/organizations/{org_id}/branches/{branch_1}/physical-verification",
        headers=h_owner,
        json={
            "facadePhotoKey": "evidence/fachada-matriz.jpg",
            "addressEvidenceKey": "evidence/placa-numero.jpg",
            "notes": "Loja na Av. Paulista",
        },
    )
    assert phys_sub.status_code == 201
    phys_id = phys_sub.json()["id"]

    # Non-admin blocked from admin queue/review
    assert client.get("/api/v1/admin/physical-verifications", headers=h_owner).status_code == 403
    assert client.post(
        f"/api/v1/admin/physical-verifications/{phys_id}/review",
        headers=h_owner,
        json={"status": "approved"},
    ).status_code == 403

    # Admin approves branch 1 physical verification
    approve_res = client.post(
        f"/api/v1/admin/physical-verifications/{phys_id}/review",
        headers=h_admin,
        json={"status": "approved", "reason": "Fachada e endereço confirmados"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "approved"

    # Public dealer storefront shows physicalStoreVerified ONLY on branch_1, NOT on branch_2!
    storefront = client.get(f"/api/v1/dealers/{org_id}")
    assert storefront.status_code == 200
    branches_map = {b["id"]: b for b in storefront.json()["branches"]}
    assert branches_map[branch_1]["physicalStoreVerified"] is True
    assert branches_map[branch_1]["pinConfirmed"] is True
    assert branches_map[branch_2]["physicalStoreVerified"] is False


def test_editable_plan_matrix_permissions_versioning_and_public_view(marco2_harness) -> None:
    client, db_path, make_headers = marco2_harness
    _seed_user(db_path, "regular-user", "User", "user@example.com")
    _seed_user(db_path, "plat-admin", "Admin", "admin@example.com", with_admin=True)

    h_user = make_headers("regular-user")
    h_admin = make_headers("plat-admin")

    # Non-admin blocked on admin matrix endpoints
    assert client.get("/api/v1/admin/plans/matrix", headers=h_user).status_code == 403
    assert (
        client.put(
            "/api/v1/admin/plans/matrix/individual_free/free_individual_listing",
            headers=h_user,
            json={"accessMode": "quota", "quotaLimit": 2},
        ).status_code
        == 403
    )

    # Admin reads seeded matrix
    admin_res = client.get("/api/v1/admin/plans/matrix", headers=h_admin)
    assert admin_res.status_code == 200
    data = admin_res.json()
    plan_codes = {p["code"] for p in data["plans"]}
    expected_plans = {
        "individual_free",
        "individual_premium",
        "prof_basic",
        "prof_plus",
        "enterprise",
    }
    assert expected_plans.issubset(plan_codes)

    # Admin edits a cell with reason -> increments versionNumber and creates audit/version records
    upd_res = client.put(
        "/api/v1/admin/plans/matrix/individual_premium/free_individual_listing",
        headers=h_admin,
        json={
            "accessMode": "quota",
            "quotaLimit": 8,
            "isPublicVisible": True,
            "effectivePolicy": "immediate",
            "reason": "Campanha Marco 2 aumento de quota",
        },
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["quotaLimit"] == 8
    assert upd_res.json()["versionNumber"] == 2

    versions_res = client.get("/api/v1/admin/plans/matrix/versions", headers=h_admin)
    assert versions_res.status_code == 200
    assert any(
        v["planCode"] == "individual_premium"
        and v["featureKey"] == "free_individual_listing"
        and v["versionNumber"] == 2
        and v["reason"] == "Campanha Marco 2 aumento de quota"
        for v in versions_res.json()
    )

    # Public matrix reflects edit and does not leak internal audit/policy fields
    pub_res = client.get("/api/v1/plans/matrix/public")
    assert pub_res.status_code == 200
    pub_json = pub_res.json()
    assert "recentVersions" not in pub_json
    matching = [
        c
        for c in pub_json["cells"]
        if c["planCode"] == "individual_premium" and c["featureKey"] == "free_individual_listing"
    ]
    assert len(matching) == 1
    assert matching[0]["quotaLimit"] == 8
    assert "effectivePolicy" not in matching[0]
    assert "reason" not in matching[0]
