"""Testes do módulo Vehicle Master: normalização, mercados, proveniência, VIN/JDM e IDOR."""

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
from app.modules.vehicle_master.normalization import (
    IdentifierValidationError,
    normalize_consumption_kml_x10,
    normalize_length_mm,
    normalize_power_kw_and_hp,
    normalize_torque_nm,
    normalize_weight_kg,
    validate_and_mask_identifier,
)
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


def _seed_user(db_path: Path, user_id: str, name: str, email: str, *, admin: bool = False) -> None:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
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
        if admin:
            conn.execute(
                "INSERT INTO profiles (id, user_id, profile_type, status, display_name,"
                " country_code, preferred_locale, created_at, updated_at)"
                " VALUES (?, ?, 'admin', 'active', ?, 'BR', 'pt-BR', ?, ?)",
                (f"prof-admin-{user_id}", user_id, name, now_iso, now_iso),
            )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture()
def vm_harness(tmp_path: Path):
    db_path = tmp_path / "vehicle-master.db"
    _apply_migrations(db_path)

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "vm-test-key"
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
        return jwt.encode(
            {
                "sub": user_id,
                "iss": "http://localhost:3000",
                "aud": "automotive-platform-api",
                "exp": datetime.now(UTC) + timedelta(minutes=15),
            },
            private_key,
            algorithm="EdDSA",
            headers={"kid": "vm-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_unit_normalization_and_identifier_masking() -> None:
    kw_x10, hp = normalize_power_kw_and_hp(150, "kW")
    assert kw_x10 == 1500
    assert hp == 201
    assert normalize_torque_nm(14.5, "kgfm") == 142
    assert normalize_consumption_kml_x10(5.0, "L/100km") == 200
    assert normalize_length_mm(463, "cm") == 4630
    assert normalize_weight_kg(3000, "lb") == 1361

    vin = validate_and_mask_identifier("9brbl3he4p0123456", "vin_iso17")
    assert vin.is_iso_standard is True
    assert vin.masked_value == "9BR**********3456"
    assert "0123456" not in vin.masked_value

    with pytest.raises(IdentifierValidationError):
        validate_and_mask_identifier("9BRBL3HE4PO123456", "vin_iso17")  # letter 'O' invalid

    jdm = validate_and_mask_identifier("NZE161-7012345", "chassis_jdm")
    assert jdm.is_iso_standard is False
    assert jdm.masked_value == "NZE161-****345"


def test_catalog_markets_provenance_unavailable_and_editorial_override(vm_harness) -> None:
    client, db_path, make_jwt = vm_harness
    _seed_user(db_path, "user-normal", "Maria", "maria@example.com")
    _seed_user(db_path, "user-admin", "Admin", "admin@example.com", admin=True)

    # Non-admin cannot import fixture
    assert (
        client.post(
            "/api/v1/admin/catalog/import-fixture",
            headers={"Authorization": f"Bearer {make_jwt('user-normal')}"},
        ).status_code
        == 403
    )

    # Admin imports fixture twice (idempotent)
    admin_headers = {"Authorization": f"Bearer {make_jwt('user-admin')}"}
    imp1 = client.post("/api/v1/admin/catalog/import-fixture", headers=admin_headers)
    imp2 = client.post("/api/v1/admin/catalog/import-fixture", headers=admin_headers)
    assert imp1.status_code == 200
    assert imp2.status_code == 200
    assert imp1.json()["configurationsImported"] == 5

    # Markets separated: BR vs JP Corolla never mixed
    jp_res = client.get("/api/v1/catalog/configurations", params={"marketCode": "JP"})
    assert jp_res.status_code == 200
    jp_items = jp_res.json()
    assert len(jp_items) == 1
    assert jp_items[0]["steeringDefault"] == "RHD"
    assert jp_items[0]["modelYear"] == 2019

    # Unavailable fields explicitly flagged (not invented)
    detail_res = client.get(f"/api/v1/catalog/configurations/{jp_items[0]['id']}")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["towingCapacityKg"] is None
    towing_spec = next(s for s in detail["specifications"] if s["fieldKey"] == "towing_capacity")
    assert towing_spec["availability"] == "unavailable"
    assert towing_spec["valueNormalized"] is None

    # Editorial override requires admin
    assert (
        client.post(
            f"/api/v1/admin/catalog/configurations/{jp_items[0]['id']}/specifications",
            headers={"Authorization": f"Bearer {make_jwt('user-normal')}"},
            json={
                "fieldKey": "urban_consumption",
                "valueRaw": "24.4",
                "rawUnit": "km/L",
                "valueNormalized": "24.4",
                "normalizedUnit": "km/L",
                "availability": "available",
                "evidenceRef": "unauthorized",
            },
        ).status_code
        == 403
    )
    ed_res = client.post(
        f"/api/v1/admin/catalog/configurations/{jp_items[0]['id']}/specifications",
        headers=admin_headers,
        json={
            "fieldKey": "highway_consumption",
            "valueRaw": "22.0",
            "rawUnit": "km/L",
            "valueNormalized": "22.0",
            "normalizedUnit": "km/L",
            "availability": "available",
            "evidenceRef": "manual-jp-ed2019-p14",
        },
    )
    assert ed_res.status_code == 200
    assert any(s["isEditorialOverride"] is True for s in ed_res.json()["specifications"])


def test_physical_vehicle_registration_separation_and_idor(vm_harness) -> None:
    client, db_path, make_jwt = vm_harness
    _seed_user(db_path, "owner-a", "Alice", "alice@example.com")
    _seed_user(db_path, "owner-b", "Bob", "bob@example.com")

    conn = libsql.connect(str(db_path))
    try:
        VehicleMasterRepository(conn).import_authorized_fixture()
    finally:
        conn.close()

    headers_a = {"Authorization": f"Bearer {make_jwt('owner-a')}"}
    headers_b = {"Authorization": f"Bearer {make_jwt('owner-b')}"}

    raw_jdm = "NZE161-7098765"
    reg_res = client.post(
        "/api/v1/vehicles",
        headers=headers_a,
        json={
            "configurationId": "cfg-toyota-corolla-jp-2019-axio",
            "manufactureYear": 2018,
            "modelYear": 2019,
            "originMarketCode": "JP",
            "saleCountryCode": "PY",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "converted_documented",
            "exteriorColor": "Prata",
            "currentOdometerKm": 64200,
            "identifierType": "chassis_jdm",
            "identifierValue": raw_jdm,
        },
    )
    assert reg_res.status_code == 201
    vehicle = reg_res.json()
    assert vehicle["maskedIdentifier"] == "NZE161-****765"
    assert raw_jdm not in json.dumps(vehicle)

    # Duplicate chassis rejected with 409 Conflict
    dup_res = client.post(
        "/api/v1/vehicles",
        headers=headers_b,
        json={
            "manufactureYear": 2019,
            "modelYear": 2019,
            "originMarketCode": "JP",
            "saleCountryCode": "PY",
            "steeringPosition": "RHD",
            "steeringConversionStatus": "original",
            "currentOdometerKm": 52000,
            "identifierType": "chassis_jdm",
            "identifierValue": raw_jdm,
        },
    )
    assert dup_res.status_code == 409

    # IDOR: Bob cannot list or view Alice's vehicle
    assert client.get("/api/v1/vehicles", headers=headers_b).json() == []
    assert client.get(f"/api/v1/vehicles/{vehicle['id']}", headers=headers_b).status_code == 403


def test_vehicle_odometer_required_and_optional_identifier_update(vm_harness) -> None:
    client, db_path, make_jwt = vm_harness
    _seed_user(db_path, "owner-c", "Carol", "carol@example.com")
    _seed_user(db_path, "owner-d", "Dave", "dave@example.com")

    conn = libsql.connect(str(db_path))
    try:
        VehicleMasterRepository(conn).import_authorized_fixture()
    finally:
        conn.close()

    headers_c = {"Authorization": f"Bearer {make_jwt('owner-c')}"}
    headers_d = {"Authorization": f"Bearer {make_jwt('owner-d')}"}

    # Missing currentOdometerKm must return 422
    missing_odo = client.post(
        "/api/v1/vehicles",
        headers=headers_c,
        json={
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "original",
        },
    )
    assert missing_odo.status_code == 422

    # Registering without identifierValue succeeds with pending status
    create_res = client.post(
        "/api/v1/vehicles",
        headers=headers_c,
        json={
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "original",
            "exteriorColor": "Branco",
            "currentOdometerKm": 18500,
        },
    )
    assert create_res.status_code == 201
    pending_vehicle = create_res.json()
    assert pending_vehicle["hasIdentifier"] is False
    assert pending_vehicle["identifierType"] is None
    assert pending_vehicle["validationStatus"] == "pending"
    assert pending_vehicle["maskedIdentifier"] == "VIN/chassi pendente"

    listed = client.get("/api/v1/vehicles", headers=headers_c).json()
    assert any(v["id"] == pending_vehicle["id"] for v in listed)
    assert (
        client.get(
            f"/api/v1/vehicles/{pending_vehicle['id']}", headers=headers_c
        ).status_code
        == 200
    )

    # IDOR: Dave cannot update Carol's vehicle identifier
    idor_res = client.patch(
        f"/api/v1/vehicles/{pending_vehicle['id']}/identifier",
        headers=headers_d,
        json={"identifierType": "chassis_jdm", "identifierValue": "ZWE211-9001122"},
    )
    assert idor_res.status_code == 403

    # Carol attaches identifier successfully
    patch_res = client.patch(
        f"/api/v1/vehicles/{pending_vehicle['id']}/identifier",
        headers=headers_c,
        json={"identifierType": "chassis_jdm", "identifierValue": "ZWE211-9001122"},
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["hasIdentifier"] is True
    assert updated["validationStatus"] == "valid_non_standard"
    assert updated["maskedIdentifier"] == "ZWE211-****122"

    # Duplicate hash rejected with 409 on PATCH
    other_veh = client.post(
        "/api/v1/vehicles",
        headers=headers_d,
        json={
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "original",
            "currentOdometerKm": 12000,
        },
    ).json()
    dup_patch = client.patch(
        f"/api/v1/vehicles/{other_veh['id']}/identifier",
        headers=headers_d,
        json={"identifierType": "chassis_jdm", "identifierValue": "ZWE211-9001122"},
    )
    assert dup_patch.status_code == 409
