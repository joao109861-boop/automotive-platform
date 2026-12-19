"""Testes Marco 3: Estoque, Ciclos, Permanência 24h, Transferência Atômica, Financeiro e CRM."""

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
from app.modules.vehicle_master.repository import VehicleMasterRepository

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


def _seed_user(db_path: Path, user_id: str, name: str, email: str) -> None:
    now_ms = int(time.time() * 1000)
    expires_ms = now_ms + 3_600_000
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
        conn.commit()
    finally:
        conn.close()


@pytest.fixture()
def marco3_harness(tmp_path: Path):
    db_path = tmp_path / "marco3.db"
    _apply_all_migrations(db_path)
    seed_conn = libsql.connect(str(db_path))
    try:
        VehicleMasterRepository(seed_conn).import_authorized_fixture()
    finally:
        seed_conn.close()

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "marco3-test-key"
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
            headers={"kid": "marco3-test-key"},
        )
        return {"Authorization": f"Bearer {tok}"}

    with TestClient(app) as client:
        yield client, db_path, make_headers


def _create_vehicle(
    client: TestClient, headers: dict[str, str], org_id: str | None, ident: str
) -> str:
    res = client.post(
        "/api/v1/vehicles",
        headers=headers,
        json={
            "organizationId": org_id,
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "original",
            "exteriorColor": "Prata",
            "currentOdometerKm": 35000,
            "identifierType": "chassis_jdm",
            "identifierValue": ident,
        },
    )
    assert res.status_code == 201
    return res.json()["id"]


def test_inventory_cycles_10day_precision_transfers_reentry_and_rbac_finance(
    marco3_harness,
) -> None:
    client, db_path, make_headers = marco3_harness
    _seed_user(db_path, "owner-1", "Dono Loja", "owner@loja.com")
    _seed_user(db_path, "seller-1", "Vendedor", "seller@loja.com")
    _seed_user(db_path, "outsider", "Visitante", "outsider@other.com")
    _seed_user(db_path, "buyer-only", "Comprador", "buyer@other.com")

    h_owner = make_headers("owner-1")
    h_seller = make_headers("seller-1")
    h_outsider = make_headers("outsider")
    h_buyer = make_headers("buyer-only")

    # Buyer cannot access inventory/dashboard (403)
    assert client.get("/api/v1/inventory/dashboard", headers=h_buyer).status_code == 403

    client.post(
        "/api/v1/identity/profiles",
        headers=h_owner,
        json={"profileType": "dealer", "countryCode": "BR", "preferredLocale": "pt-BR"},
    )
    org_id = client.post(
        "/api/v1/organizations",
        headers=h_owner,
        json={"orgType": "dealer", "name": "AutoBrasil Sul", "countryCode": "BR"},
    ).json()["id"]

    branch_1 = client.post(
        f"/api/v1/organizations/{org_id}/branches",
        headers=h_owner,
        json={"name": "Matriz Curitiba", "city": "Curitiba", "countryCode": "BR"},
    ).json()["id"]
    branch_2 = client.post(
        f"/api/v1/organizations/{org_id}/branches",
        headers=h_owner,
        json={"name": "Filial Londrina", "city": "Londrina", "countryCode": "BR"},
    ).json()["id"]

    # Empty dashboard returns insufficient data (never fake zero)
    empty_dash = client.get(
        f"/api/v1/inventory/dashboard?organizationId={org_id}", headers=h_owner
    )
    assert empty_dash.status_code == 200
    assert empty_dash.json()["insufficientActiveData"] is True
    assert empty_dash.json()["insufficientSoldData"] is True
    assert empty_dash.json()["soldAverageDays"] is None

    veh_1 = _create_vehicle(client, h_owner, org_id, "NZE161-7012345")
    veh_2 = _create_vehicle(client, h_owner, org_id, "NZE161-7012346")

    # Consigned without authorization ref must fail (422)
    bad_cons = client.post(
        "/api/v1/inventory/periods",
        headers=h_owner,
        json={
            "organizationId": org_id,
            "branchId": branch_1,
            "vehicleId": veh_2,
            "stockCategory": "consigned",
        },
    )
    assert bad_cons.status_code == 422

    # Retroactive entry without reason must fail (422)
    bad_retro = client.post(
        "/api/v1/inventory/periods",
        headers=h_owner,
        json={
            "organizationId": org_id,
            "branchId": branch_1,
            "vehicleId": veh_1,
            "stockEntryAt": "2026-12-01T10:00:00Z",
        },
    )
    assert bad_retro.status_code == 422

    # Valid entry on 2026-12-01T10:00:00Z
    entry_res = client.post(
        "/api/v1/inventory/periods",
        headers=h_owner,
        json={
            "organizationId": org_id,
            "branchId": branch_1,
            "vehicleId": veh_1,
            "stockCategory": "owned",
            "stockEntryAt": "2026-12-01T10:00:00Z",
            "retroactiveReason": "Entrada fiscal emitida no pátio em 01/12",
            "acquisitionCostMinor": 8000000,
            "prepCostMinor": 200000,
            "askingPriceMinor": 9800000,
            "currencyCode": "BRL",
        },
    )
    assert entry_res.status_code == 201
    period_1 = entry_res.json()["id"]

    # Simultaneous open period conflict on same vehicle + org -> 422
    dup_res = client.post(
        "/api/v1/inventory/periods",
        headers=h_owner,
        json={
            "organizationId": org_id,
            "branchId": branch_2,
            "vehicleId": veh_1,
            "stockEntryAt": "2026-12-02T10:00:00Z",
            "retroactiveReason": "Tentativa duplicada",
        },
    )
    assert dup_res.status_code == 422
    assert "active_inventory_period_conflict" in dup_res.json()["detail"]["message"]

    # Reserve does NOT set stockExitAt
    res_btn = client.patch(
        f"/api/v1/inventory/periods/{period_1}/status",
        headers=h_owner,
        json={"stockStatus": "reserved", "reason": "Sinal pago"},
    )
    assert res_btn.status_code == 200
    assert res_btn.json()["stockStatus"] == "reserved"
    assert res_btn.json()["stockExitAt"] is None

    # Atomic transfer on 2026-12-05T10:00:00Z to branch_2
    trf_res = client.post(
        f"/api/v1/inventory/periods/{period_1}/transfer",
        headers=h_owner,
        json={"targetBranchId": branch_2, "transferAt": "2026-12-05T10:00:00Z"},
    )
    assert trf_res.status_code == 200
    assert trf_res.json()["closedOriginPeriod"]["exitReason"] == "transfer"
    period_2 = trf_res.json()["openedDestinationPeriod"]["id"]
    assert trf_res.json()["openedDestinationPeriod"]["originCycleId"] == period_1
    assert trf_res.json()["openedDestinationPeriod"]["cycleNumber"] == 2

    # Consolidated dashboard on 2026-12-11T10:00:00Z shows activeCount=1 and 10.0 consolidated days
    dash_open = client.get(
        f"/api/v1/inventory/dashboard?organizationId={org_id}&referenceAt=2026-12-11T10:00:00Z",
        headers=h_owner,
    ).json()
    assert dash_open["activeCount"] == 1
    assert dash_open["activeAverageDays"] == 10.0
    assert dash_open["soldCount"] == 0
    assert dash_open["otherExitsCount"] == 0

    # Invalid exit before entry must fail (422)
    bad_exit = client.post(
        f"/api/v1/inventory/periods/{period_2}/exit",
        headers=h_owner,
        json={"exitReason": "sale", "stockExitAt": "2026-12-04T10:00:00Z"},
    )
    assert bad_exit.status_code == 422

    # Record sale without physical exit -> sets saleAt, keeps stockExitAt None
    sale_no_exit = client.post(
        "/api/v1/inventory/sales",
        headers=h_owner,
        json={
            "organizationId": org_id,
            "periodId": period_2,
            "vehicleId": veh_1,
            "saleAt": "2026-12-10T15:00:00Z",
            "salePriceMinor": 9600000,
            "acquisitionCostMinor": 8000000,
            "prepCostMinor": 200000,
            "confirmPhysicalExit": False,
        },
    )
    assert sale_no_exit.status_code == 201
    assert sale_no_exit.json()["physicalExitConfirmed"] is False

    # Close physical exit on 2026-12-11T10:00:00Z -> consolidated sold duration == 10.0 days
    exit_ok = client.post(
        f"/api/v1/inventory/periods/{period_2}/exit",
        headers=h_owner,
        json={"exitReason": "sale", "stockExitAt": "2026-12-11T10:00:00Z"},
    )
    assert exit_ok.status_code == 200
    assert exit_ok.json()["consolidatedElapsedDays"] == 10.0
    assert exit_ok.json()["elapsedHours"] == 144.0

    # Re-entry creates cycle 3 without overwriting history
    reentry_res = client.post(
        "/api/v1/inventory/periods",
        headers=h_owner,
        json={
            "organizationId": org_id,
            "branchId": branch_2,
            "vehicleId": veh_1,
            "stockCategory": "consigned",
            "thirdPartyAuthorizationRef": "AUT-CONSIG-99",
            "stockEntryAt": "2026-12-12T10:00:00Z",
            "retroactiveReason": "Reentrada consignada registrada em 12/12",
            "askingPriceMinor": 9200000,
        },
    )
    assert reentry_res.status_code == 201
    assert reentry_res.json()["cycleNumber"] == 3

    # Also add veh_2 owned to check owned vs consigned separation
    assert (
        client.post(
            "/api/v1/inventory/periods",
            headers=h_owner,
            json={
                "organizationId": org_id,
                "branchId": branch_1,
                "vehicleId": veh_2,
                "stockCategory": "owned",
                "acquisitionCostMinor": 5000000,
                "stockEntryAt": "2026-12-12T10:00:00Z",
                "retroactiveReason": "Entrada de estoque proprio registrada em 12/12",
            },
        ).status_code
        == 201
    )

    dash_final = client.get(
        f"/api/v1/inventory/dashboard?organizationId={org_id}&referenceAt=2026-12-12T10:00:00Z",
        headers=h_owner,
    ).json()
    assert dash_final["soldCount"] == 1
    assert dash_final["soldAverageDays"] == 10.0
    assert dash_final["financialSummary"]["ownedImmobilizedCapitalMinor"] == 5000000
    assert dash_final["financialSummary"]["consignedImmobilizedCapitalMinor"] == 9200000

    # Outsider IDOR blocked (403)
    assert (
        client.get(f"/api/v1/inventory/periods?organizationId={org_id}", headers=h_outsider)
        .status_code
        == 403
    )

    # Add Seller (no finance.view permission) -> can view inventory, financial summary restricted
    overview = client.get(
        f"/api/v1/organizations/{org_id}/hierarchy/overview", headers=h_owner
    ).json()
    seller_role_id = next(r["id"] for r in overview["roles"] if r["code"] == "seller")
    assert (
        client.post(
            f"/api/v1/organizations/{org_id}/hierarchy/members",
            headers=h_owner,
            json={
                "email": "seller@loja.com",
                "orgRoleIds": [seller_role_id],
                "scopeType": "branch",
                "branchIds": [branch_1],
            },
        ).status_code
        == 201
    )
    seller_dash = client.get(
        f"/api/v1/inventory/dashboard?organizationId={org_id}", headers=h_seller
    )
    assert seller_dash.status_code == 200
    assert seller_dash.json()["financialSummary"]["accessRestricted"] is True
    assert seller_dash.json()["financialSummary"]["grossProfitMinor"] is None


def test_crm_whatsapp_funnel_activities_and_cross_org_isolation(marco3_harness) -> None:
    client, db_path, make_headers = marco3_harness
    _seed_user(db_path, "crm-owner", "Patrícia", "patricia@pro.com")
    _seed_user(db_path, "other-pro", "Outro", "other@pro.com")

    h_pro = make_headers("crm-owner")
    h_other = make_headers("other-pro")

    for hdr in (h_pro, h_other):
        assert (
            client.post(
                "/api/v1/identity/profiles",
                headers=hdr,
                json={
                    "profileType": "independent_pro",
                    "countryCode": "BR",
                    "preferredLocale": "pt-BR",
                },
            ).status_code
            == 201
        )

    contact_res = client.post(
        "/api/v1/crm/contacts",
        headers=h_pro,
        json={"name": "João Cliente", "phoneE164": "+5511999887766", "city": "São Paulo"},
    )
    assert contact_res.status_code == 201
    contact_id = contact_res.json()["id"]

    lead_res = client.post(
        "/api/v1/crm/leads",
        headers=h_pro,
        json={"contactId": contact_id, "budgetMaxMinor": 15000000, "hasTradeIn": True},
    )
    assert lead_res.status_code == 201
    lead_id = lead_res.json()["id"]
    assert lead_res.json()["stage"] == "interest"

    # WhatsApp click increments count but does NOT mark contact_confirmed automatically
    wa_res = client.post(f"/api/v1/crm/leads/{lead_id}/whatsapp-intent", headers=h_pro, json={})
    assert wa_res.status_code == 200
    assert wa_res.json()["whatsappClickCount"] == 1
    assert "wa.me/5511999887766" in wa_res.json()["whatsappUrl"]

    overview = client.get("/api/v1/crm/overview", headers=h_pro).json()
    assert overview["internalChatEnabled"] is False
    assert overview["leads"][0]["stage"] == "interest"

    # Manual activity contact_confirmed moves from interest -> contact_confirmed
    act_res = client.post(
        f"/api/v1/crm/leads/{lead_id}/activities",
        headers=h_pro,
        json={"activityType": "contact_confirmed", "summary": "Cliente respondeu no WhatsApp"},
    )
    assert act_res.status_code == 201

    # Stage lost without lossReason fails (422); with reason succeeds
    assert (
        client.patch(f"/api/v1/crm/leads/{lead_id}", headers=h_pro, json={"stage": "lost"})
        .status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/crm/leads/{lead_id}",
            headers=h_pro,
            json={"stage": "lost", "lossReason": "Comprou outro modelo"},
        ).status_code
        == 200
    )

    # Other user cannot touch lead (403)
    assert (
        client.post(f"/api/v1/crm/leads/{lead_id}/whatsapp-intent", headers=h_other, json={})
        .status_code
        == 403
    )

    # Store event endpoint logs vitrine view
    se_res = client.post(
        "/api/v1/analytics/store-events",
        json={"sellerUserId": "crm-owner", "eventType": "store_view", "countryCode": "BR"},
    )
    assert se_res.status_code == 201
