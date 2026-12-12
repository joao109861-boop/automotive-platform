"""Testes Etapa 09 — AutoParts Connect: busca sem lead, catálogo opcional e leads justos."""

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
    org_id: str | None = None,
    org_type: str = "parts_supplier",
    country_code: str = "BR",
) -> None:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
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
            " VALUES (?, ?, ?, 'active', ?, ?, 'pt-BR', ?, ?)",
            (
                f"prof-{user_id}",
                user_id,
                profile_type,
                f"Nome {user_id}",
                country_code,
                now_iso,
                now_iso,
            ),
        )
        if org_id:
            conn.execute(
                "INSERT INTO organizations (id, slug, org_type, name, country_code,"
                " verification_status, commercial_address, created_by_user_id,"
                " created_at, updated_at)"
                " VALUES (?, ?, ?, ?, ?, 'unverified', 'Rua Comercial, 50', ?, ?, ?)",
                (
                    org_id,
                    f"slug-{org_id}",
                    org_type,
                    f"Org {org_id}",
                    country_code,
                    user_id,
                    now_iso,
                    now_iso,
                ),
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
        conn.commit()
    finally:
        conn.close()


@pytest.fixture()
def parts_harness(tmp_path: Path):
    db_path = tmp_path / "autoparts.db"
    _apply_migrations(db_path)

    conn = libsql.connect(str(db_path))
    try:
        VehicleMasterRepository(conn).import_authorized_fixture()
    finally:
        conn.close()

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "parts-test-key"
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
            headers={"kid": "parts-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_autoparts_search_without_lead_equal_regional_distribution_and_quotes(
    parts_harness,
) -> None:
    client, db_path, make_jwt = parts_harness

    _seed_user(db_path, "buyer-1", "buyer1@example.com", profile_type="buyer")
    _seed_user(
        db_path,
        "sup-cat",
        "supcat@example.com",
        profile_type="parts_supplier",
        org_id="org-sup-catalog",
        country_code="BR",
    )
    _seed_user(
        db_path,
        "sup-nocat",
        "supnocat@example.com",
        profile_type="parts_supplier",
        org_id="org-sup-nocatalog",
        country_code="BR",
    )
    _seed_user(
        db_path,
        "sup-py",
        "suppy@example.com",
        profile_type="parts_supplier",
        org_id="org-sup-py",
        country_code="PY",
    )
    _seed_user(
        db_path,
        "dealer-not-parts",
        "dealernp@example.com",
        profile_type="dealer",
        org_id="org-dealer-not-parts",
        org_type="dealer",
    )

    buyer_h = {"Authorization": f"Bearer {make_jwt('buyer-1')}"}
    sup_cat_h = {"Authorization": f"Bearer {make_jwt('sup-cat')}"}
    sup_nocat_h = {"Authorization": f"Bearer {make_jwt('sup-nocat')}"}
    sup_py_h = {"Authorization": f"Bearer {make_jwt('sup-py')}"}
    dealer_h = {"Authorization": f"Bearer {make_jwt('dealer-not-parts')}"}

    # 1. Organização que não é parts_supplier não cria fornecedor (403)
    bad_sup = client.post(
        "/api/v1/parts/suppliers",
        headers=dealer_h,
        json={
            "organizationId": "org-dealer-not-parts",
            "name": "Loja Tentando",
            "countryCode": "BR",
            "city": "Curitiba",
            "regionLabel": "Centro",
            "deliveryModes": ["pickup"],
        },
    )
    assert bad_sup.status_code == 403

    # 2. Cadastra 2 fornecedores elegíveis em Curitiba BR (1 com catálogo opcional, 1 sem catálogo)
    # e 1 inelegível no Paraguai
    s1 = client.post(
        "/api/v1/parts/suppliers",
        headers=sup_cat_h,
        json={
            "organizationId": "org-sup-catalog",
            "name": "Curitiba Peças Catálogo",
            "countryCode": "BR",
            "city": "Curitiba",
            "regionLabel": "Centro",
            "deliveryModes": ["pickup", "local_delivery"],
            "categoryCodes": ["filters_fluids", "brakes"],
            "specializedMakes": ["Toyota"],
        },
    )
    assert s1.status_code == 201
    sup1_id = s1.json()["id"]
    assert s1.json()["publicReviewsDisabled"] is True
    assert s1.json()["inventoryTrackingDisabled"] is True

    prod_res = client.post(
        f"/api/v1/parts/suppliers/{sup1_id}/products",
        headers=sup_cat_h,
        json={
            "categoryCode": "filters_fluids",
            "title": "Filtro Óleo Corolla Hybrid Denso",
            "manufacturerBrand": "Denso OEM",
            "oemCode": "90915-YZZN1",
            "applicationSummary": "Toyota Corolla Hybrid 2020-2024",
            "condition": "new_oem",
            "optionalPriceMinor": 8900,
            "currencyCode": "BRL",
            "warrantyDays": 90,
        },
    )
    assert prod_res.status_code == 201

    s2 = client.post(
        "/api/v1/parts/suppliers",
        headers=sup_nocat_h,
        json={
            "organizationId": "org-sup-nocatalog",
            "name": "Batel Autopeças Sem Catálogo",
            "countryCode": "BR",
            "city": "Curitiba",
            "regionLabel": "Batel",
            "deliveryModes": ["pickup"],
            "categoryCodes": ["filters_fluids"],
        },
    )
    assert s2.status_code == 201
    sup2_id = s2.json()["id"]
    assert s2.json()["hasOptionalCatalog"] is False

    s3 = client.post(
        "/api/v1/parts/suppliers",
        headers=sup_py_h,
        json={
            "organizationId": "org-sup-py",
            "name": "Asunción Repuestos",
            "countryCode": "PY",
            "city": "Asunción",
            "regionLabel": "Central",
            "deliveryModes": ["pickup"],
            "categoryCodes": ["filters_fluids"],
        },
    )
    assert s3.status_code == 201
    sup3_id = s3.json()["id"]

    # 3. Busca por OEM e por sintoma NÃO gera nenhum lead
    oem_search = client.post(
        "/api/v1/parts/search",
        headers=buyer_h,
        json={"query": "90915-YZZN1", "inputMode": "oem"},
    )
    assert oem_search.status_code == 200
    assert oem_search.json()["leadGenerated"] is False
    assert oem_search.json()["paidCallBlocked"] is True
    assert len(oem_search.json()["results"]) >= 2

    sym_search = client.post(
        "/api/v1/parts/search",
        headers=buyer_h,
        json={"query": "barulho ao frear", "inputMode": "voice"},
    )
    assert sym_search.status_code == 200
    assert sym_search.json()["leadGenerated"] is False
    assert "não afirma diagnóstico" in sym_search.json()["compatibilityWarning"]

    # Nenhuma solicitação nem lead gerado após pesquisas
    assert len(client.get("/api/v1/parts/requests?scope=supplier", headers=sup_cat_h).json()) == 0

    # 4. Solicitação sem autorização falha com 422
    unauth_req = client.post(
        "/api/v1/parts/requests",
        headers=buyer_h,
        json={
            "categoryCode": "filters_fluids",
            "partQuery": "Filtro de óleo 90915-YZZN1",
            "oemCode": "90915-YZZN1",
            "vehicleSummary": "Toyota Corolla Hybrid 2023",
            "countryCode": "BR",
            "city": "Curitiba",
            "authorizedDistribution": False,
            "idempotencyKey": "pr-unauth-1",
        },
    )
    assert unauth_req.status_code == 422

    # 5. Solicitação autorizada distribui para TODOS elegíveis da região (com e sem catálogo)
    ok_req_payload = {
        "categoryCode": "filters_fluids",
        "partQuery": "Filtro de óleo 90915-YZZN1",
        "oemCode": "90915-YZZN1",
        "vehicleSummary": "Toyota Corolla Hybrid 2023",
        "countryCode": "BR",
        "city": "Curitiba",
        "authorizedDistribution": True,
        "idempotencyKey": "pr-ok-1",
    }
    req1 = client.post("/api/v1/parts/requests", headers=buyer_h, json=ok_req_payload)
    assert req1.status_code == 201
    assert req1.json()["deliveredLeadCount"] == 2
    req_id = req1.json()["id"]

    # Retry idempotente mantém exatamente 2 leads sem duplicação
    req_dup = client.post("/api/v1/parts/requests", headers=buyer_h, json=ok_req_payload)
    assert req_dup.status_code == 201
    assert req_dup.json()["id"] == req_id
    assert req_dup.json()["deliveredLeadCount"] == 2

    # Fornecedor com catálogo E fornecedor sem catálogo recebem; Paraguai NÃO recebe
    assert len(client.get("/api/v1/parts/requests?scope=supplier", headers=sup_cat_h).json()) == 1
    assert (
        len(client.get("/api/v1/parts/requests?scope=supplier", headers=sup_nocat_h).json()) == 1
    )
    assert len(client.get("/api/v1/parts/requests?scope=supplier", headers=sup_py_h).json()) == 0

    # Fornecedor inelegível não pode enviar proposta (403)
    bad_qt = client.post(
        f"/api/v1/parts/requests/{req_id}/quotes",
        headers=sup_py_h,
        json={
            "supplierId": sup3_id,
            "totalPriceMinor": 9500,
            "currencyCode": "BRL",
            "manufacturerBrand": "Denso",
            "condition": "new_oem",
            "deliveryDays": 5,
            "warrantyDays": 90,
        },
    )
    assert bad_qt.status_code == 403

    # Ambos elegíveis enviam propostas com disponibilidade confirmada e pagamento externo
    q1 = client.post(
        f"/api/v1/parts/requests/{req_id}/quotes",
        headers=sup_cat_h,
        json={
            "supplierId": sup1_id,
            "totalPriceMinor": 8900,
            "currencyCode": "BRL",
            "manufacturerBrand": "Denso OEM",
            "condition": "new_oem",
            "oemCodeConfirmed": "90915-YZZN1",
            "deliveryDays": 1,
            "warrantyDays": 90,
        },
    )
    assert q1.status_code == 201

    q2 = client.post(
        f"/api/v1/parts/requests/{req_id}/quotes",
        headers=sup_nocat_h,
        json={
            "supplierId": sup2_id,
            "totalPriceMinor": 8200,
            "currencyCode": "BRL",
            "manufacturerBrand": "Toyota Genuine",
            "condition": "new_genuine",
            "oemCodeConfirmed": "90915-YZZN1",
            "deliveryDays": 2,
            "warrantyDays": 180,
        },
    )
    assert q2.status_code == 201
    quote2_id = q2.json()["id"]
    assert q2.json()["availabilityConfirmedInQuote"] is True

    # 6. Solicitante escolhe proposta e recebe link WhatsApp + pagamento externo
    sel_res = client.post(f"/api/v1/parts/quotes/{quote2_id}/select", headers=buyer_h)
    assert sel_res.status_code == 200
    assert sel_res.json()["whatsappUrl"].startswith("https://wa.me/")
    assert "Pagamento externo direto ao fornecedor" in sel_res.json()["paymentNotice"]

    # 7. Fornecedor sem catálogo declara venda e consulta dashboard real
    sale_res = client.post(
        "/api/v1/parts/sales-reports",
        headers=sup_nocat_h,
        json={
            "partsRequestId": req_id,
            "partsQuoteId": quote2_id,
            "supplierId": sup2_id,
            "declaredAmountMinor": 8200,
            "currencyCode": "BRL",
        },
    )
    assert sale_res.status_code == 201
    assert sale_res.json()["evidenceStatus"] == "declared_by_partner"

    dash = client.get("/api/v1/parts/dashboard", headers=sup_nocat_h).json()
    assert dash["leadsReceived"] == 1
    assert dash["quotesSubmitted"] == 1
    assert dash["declaredSalesCount"] == 1
