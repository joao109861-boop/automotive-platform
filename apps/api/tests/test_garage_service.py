"""Testes Etapa 08 — AutoPassport, Garagem, Manuais, Oficinas, Orçamentos e Agenda."""

from __future__ import annotations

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


def _seed_actor(
    db_path: Path,
    user_id: str,
    name: str,
    email: str,
    *,
    profile_type: str = "buyer",
    org_id: str | None = None,
    org_type: str = "workshop",
    vehicle_config_id: str | None = "cfg-toyota-corolla-br-2023-hybrid",
    with_vehicle: bool = True,
) -> str | None:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    veh_id = f"g-veh-{user_id}-{uuid4().hex[:6]}" if with_vehicle else None
    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT INTO user (id, name, email, email_verified, created_at, updated_at)"
            " VALUES (?, ?, ?, 0, ?, ?)",
            (user_id, name, email, now_ms, now_ms),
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
            (f"prof-{user_id}", user_id, profile_type, name, now_iso, now_iso),
        )
        if org_id:
            conn.execute(
                "INSERT INTO organizations (id, slug, org_type, name, country_code,"
                " verification_status, commercial_address, created_by_user_id,"
                " created_at, updated_at)"
                " VALUES (?, ?, ?, ?, 'BR', 'unverified', 'Rua das Oficinas, 200', ?, ?, ?)",
                (org_id, f"slug-{org_id}", org_type, f"Org {org_id}", user_id, now_iso, now_iso),
            )
            conn.execute(
                "INSERT OR IGNORE INTO roles (id, scope, description)"
                " VALUES ('owner', 'organization', 'Owner')"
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
                " VALUES (?, ?, ?, NULL, 2023, 2023, 'BR', 'BR', 'LHD', 'original',"
                " 'Cinza Grafite', 18000, 'registered', ?, ?)",
                (veh_id, vehicle_config_id, user_id, now_iso, now_iso),
            )
        conn.commit()
    finally:
        conn.close()
    return veh_id


@pytest.fixture()
def garage_harness(tmp_path: Path):
    db_path = tmp_path / "garage.db"
    _apply_migrations(db_path)

    conn = libsql.connect(str(db_path))
    try:
        VehicleMasterRepository(conn).import_authorized_fixture()
    finally:
        conn.close()

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "gar-test-key"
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
            headers={"kid": "gar-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_passport_odometer_maintenance_projection_workshops_quotes_and_transfer(
    garage_harness,
) -> None:
    client, db_path, make_jwt = garage_harness

    veh_corolla = _seed_actor(
        db_path,
        "owner-a",
        "Ana Beatriz Silva",
        "anabeatriz.privado@example.com",
        vehicle_config_id="cfg-toyota-corolla-br-2023-hybrid",
    )
    veh_unconfigured = _seed_actor(
        db_path,
        "owner-noconfig",
        "Marcos Lima",
        "marcos@example.com",
        vehicle_config_id=None,
    )
    _seed_actor(
        db_path,
        "ws-owner",
        "Oficina Híbrida",
        "contato@oficinahibrida.example.com",
        profile_type="workshop",
        org_id="org-workshop-curitiba",
        org_type="workshop",
        with_vehicle=False,
    )
    _seed_actor(
        db_path,
        "dealer-nonws",
        "Loja Sem Oficina",
        "dealer@example.com",
        profile_type="dealer",
        org_id="org-dealer-only",
        org_type="dealer",
        with_vehicle=False,
    )
    _seed_actor(
        db_path,
        "new-owner-b",
        "Gustavo Alves",
        "gustavo.novo@example.com",
        with_vehicle=False,
    )

    assert veh_corolla and veh_unconfigured

    owner_h = {"Authorization": f"Bearer {make_jwt('owner-a')}"}
    noconf_h = {"Authorization": f"Bearer {make_jwt('owner-noconfig')}"}
    ws_h = {"Authorization": f"Bearer {make_jwt('ws-owner')}"}
    dealer_h = {"Authorization": f"Bearer {make_jwt('dealer-nonws')}"}
    new_owner_h = {"Authorization": f"Bearer {make_jwt('new-owner-b')}"}

    # 1. IDOR: oficina não lê passaporte do proprietário sem autorização
    assert client.get(f"/api/v1/passport/vehicles/{veh_corolla}", headers=ws_h).status_code == 403

    # 2. Odômetro: alta normal + queda gera flag não acusatória
    odo1 = client.post(
        f"/api/v1/passport/vehicles/{veh_corolla}/odometer",
        headers=owner_h,
        json={"readingKm": 21500, "sourceLabel": "Painel", "evidenceLevel": "declared"},
    )
    assert odo1.status_code == 201
    assert odo1.json()["rollbackReviewFlagged"] is False

    odo_drop = client.post(
        f"/api/v1/passport/vehicles/{veh_corolla}/odometer",
        headers=owner_h,
        json={"readingKm": 19000, "sourceLabel": "Foto anúncio", "evidenceLevel": "declared"},
    )
    assert odo_drop.status_code == 201
    assert odo_drop.json()["rollbackReviewFlagged"] is True
    assert "sem acusação automática de fraude" in odo_drop.json()["reviewNote"]

    # 3. Plano de manutenção: km/tempo, uso severo, sem prova confirmada e sem invenção
    plan_normal = client.get(
        f"/api/v1/garage/vehicles/{veh_corolla}/maintenance-plan",
        headers=owner_h,
        params={"monthlyKm": 1500, "severeUsage": False},
    ).json()
    assert plan_normal["planStatus"] == "available_authorized"
    oil_rule = next(r for r in plan_normal["rules"] if r["serviceCode"] == "oil_filters")
    assert oil_rule["intervalKm"] == 10000
    assert oil_rule["proofStatus"] == "unconfirmed_no_proof"

    plan_severe = client.get(
        f"/api/v1/garage/vehicles/{veh_corolla}/maintenance-plan",
        headers=owner_h,
        params={"monthlyKm": 1500, "severeUsage": True},
    ).json()
    oil_severe = next(r for r in plan_severe["rules"] if r["serviceCode"] == "oil_filters")
    assert oil_severe["intervalKm"] == 5000

    # Veículo sem configuração vinculada NÃO inventa intervalos
    plan_missing = client.get(
        f"/api/v1/garage/vehicles/{veh_unconfigured}/maintenance-plan",
        headers=noconf_h,
    ).json()
    assert plan_missing["planStatus"] == "unavailable_no_authorized_manual"
    assert plan_missing["rules"] == []

    # 4. Oficina especializada: bloqueia org dealer (403) e cadastra org workshop (201)
    bad_ws = client.post(
        "/api/v1/workshops",
        headers=dealer_h,
        json={
            "organizationId": "org-dealer-only",
            "name": "Loja Tentando Ser Oficina",
            "countryCode": "BR",
            "city": "Curitiba",
            "regionLabel": "Centro",
            "providerCategories": ["mechanics"],
        },
    )
    assert bad_ws.status_code == 403

    ws_res = client.post(
        "/api/v1/workshops",
        headers=ws_h,
        json={
            "organizationId": "org-workshop-curitiba",
            "name": "AutoTech Híbridos Curitiba",
            "countryCode": "BR",
            "city": "Curitiba",
            "regionLabel": "Batel",
            "commercialAddress": "Av. Batel, 450",
            "providerCategories": ["mechanics", "auto_electric", "inspection"],
            "certifications": ["Híbridos Alta Tensão"],
            "specializedMakes": ["Toyota", "GWM"],
        },
    )
    assert ws_res.status_code == 201
    ws_id = ws_res.json()["id"]
    assert "fora da plataforma" in ws_res.json()["externalPaymentNotice"]

    # 5. Solicitação de serviço, orçamento comparável, agendamento e conclusão comprovada
    sr_res = client.post(
        "/api/v1/service-requests",
        headers=owner_h,
        json={
            "vehicleId": veh_corolla,
            "category": "mechanics",
            "title": "Revisão periódica de óleo e filtros",
            "description": "Troca de óleo 0W20, filtro de óleo e inspeção preventiva.",
            "countryCode": "BR",
            "city": "Curitiba",
            "odometerKm": 21500,
        },
    )
    assert sr_res.status_code == 201
    sr_id = sr_res.json()["id"]

    # Proprietário comum não lista demandas com scope=workshop (403)
    assert (
        client.get("/api/v1/service-requests", headers=owner_h, params={"scope": "workshop"})
        .status_code
        == 403
    )

    qt_res = client.post(
        f"/api/v1/service-requests/{sr_id}/quotes",
        headers=ws_h,
        json={
            "workshopId": ws_id,
            "partsCostMinor": 42000,
            "laborCostMinor": 28000,
            "currencyCode": "BRL",
            "estimatedDays": 1,
            "warrantyDays": 180,
            "notes": "Peças originais com emissão de OS.",
        },
    )
    assert qt_res.status_code == 201
    quote_id = qt_res.json()["id"]
    assert qt_res.json()["totalCostMinor"] == 70000

    appt_res = client.post(
        "/api/v1/appointments",
        headers=owner_h,
        json={
            "serviceRequestId": sr_id,
            "serviceQuoteId": quote_id,
            "scheduledFor": "2026-12-20T10:00:00Z",
        },
    )
    assert appt_res.status_code == 201
    appt_id = appt_res.json()["id"]

    # Somente a oficina pode concluir o agendamento e gravar partner_verified
    assert (
        client.post(
            f"/api/v1/appointments/{appt_id}/complete",
            headers=owner_h,
            json={"completionOdometerKm": 21650},
        ).status_code
        == 403
    )

    comp_res = client.post(
        f"/api/v1/appointments/{appt_id}/complete",
        headers=ws_h,
        json={
            "serviceCode": "oil_filters",
            "completionOdometerKm": 21650,
            "proofReference": "NF-OS-2026-8841",
            "completionNotes": "Óleo e filtro substituídos sem anomalias.",
        },
    )
    assert comp_res.status_code == 200
    assert comp_res.json()["maintenanceRecordId"] is not None

    plan_after = client.get(
        f"/api/v1/garage/vehicles/{veh_corolla}/maintenance-plan",
        headers=owner_h,
    ).json()
    oil_after = next(r for r in plan_after["rules"] if r["serviceCode"] == "oil_filters")
    assert oil_after["proofStatus"] == "confirmed"
    assert oil_after["lastPerformedKm"] == 21650

    # 6. Transferência preserva histórico técnico e protege identidade do dono anterior
    tr_res = client.post(
        f"/api/v1/passport/vehicles/{veh_corolla}/transfer",
        headers=owner_h,
        json={"newOwnerEmail": "gustavo.novo@example.com"},
    )
    assert tr_res.status_code == 200
    assert tr_res.json()["previousOwnerIdentityProtected"] is True
    assert tr_res.json()["historyPreserved"] is True

    # Dono anterior perde acesso (403) e novo dono vê histórico intacto sem PII anterior
    assert (
        client.get(f"/api/v1/passport/vehicles/{veh_corolla}", headers=owner_h).status_code == 403
    )
    new_passport = client.get(
        f"/api/v1/passport/vehicles/{veh_corolla}", headers=new_owner_h
    ).json()
    assert new_passport["previousOwnersCount"] == 1
    assert len(new_passport["maintenanceRecords"]) == 1
    serialized = json.dumps(new_passport)
    assert "anabeatriz.privado@example.com" not in serialized
    assert "Ana Beatriz Silva" not in serialized
