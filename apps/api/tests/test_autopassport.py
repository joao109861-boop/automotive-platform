"""Testes do módulo AutoPassport (Fase 3): captura histórica, elegibilidade, backfill e admin."""

from __future__ import annotations

import io
import json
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
from PIL import Image, ImageDraw

from app.core.config import MONOREPO_ROOT, Settings, get_settings
from app.core.security import JWKSJwtVerifier, get_jwt_verifier
from app.main import create_app
from app.modules.autopassport.capture import AutoPassportCaptureService
from app.modules.autopassport.eligibility import evaluate_autoreport_eligibility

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


def _make_png() -> bytes:
    img = Image.new("RGB", (240, 160), color=(230, 235, 240))
    draw = ImageDraw.Draw(img)
    draw.rectangle([40, 50, 200, 130], fill=(45, 50, 58))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _seed_user(db_path: Path, user_id: str, email: str, profile_type: str) -> None:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT OR IGNORE INTO user (id, name, email, email_verified, created_at, updated_at)"
            " VALUES (?, ?, ?, 1, ?, ?)",
            (user_id, f"User {user_id}", email, now_ms, now_ms),
        )
        conn.execute(
            "INSERT OR IGNORE INTO session (id, expires_at, token, created_at, updated_at, user_id)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (f"sess-{user_id}", now_ms + 3_600_000, f"tok-{user_id}", now_ms, now_ms, user_id),
        )
        conn.execute(
            "INSERT OR IGNORE INTO profiles (id, user_id, profile_type, display_name, status,"
            " created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)",
            (f"prof-{user_id}-{profile_type}", user_id, profile_type, user_id, now_iso, now_iso),
        )
        conn.commit()
    finally:
        conn.close()


@pytest.fixture
def ap_harness(tmp_path: Path):
    db_path = tmp_path / "autopassport.db"
    _apply_migrations(db_path)

    priv_key = ed25519.Ed25519PrivateKey.generate()
    pub_jwk = json.loads(OKPAlgorithm.to_jwk(priv_key.public_key()))
    pub_jwk["kid"] = "ap-test-kid"
    pub_jwk["alg"] = "EdDSA"
    pub_jwk["use"] = "sig"

    settings = Settings(
        APP_ENV="test",
        TURSO_DATABASE_URL=f"file:{db_path.as_posix()}",
        AUTH_ISSUER="http://localhost:3000",
        AUTH_AUDIENCE="automotive-platform-api",
        AUTH_JWKS_URL="http://localhost:3000/api/auth/jwks",
        AUTH_REQUIRE_ACTIVE_SESSION=True,
        AI_PAID_CALLS_ENABLED=False,
        NOTIFICATIONS_TEST_MODE=True,
        PAYMENTS_TEST_MODE=True,
    )
    verifier = JWKSJwtVerifier(
        jwks_url=settings.auth_jwks_url,
        issuer=settings.auth_issuer,
        audience=settings.auth_audience,
        static_jwks={"keys": [pub_jwk]},
    )

    def make_jwt(user_id: str) -> str:
        now = datetime.now(UTC)
        payload = {
            "sub": user_id,
            "sid": f"sess-{user_id}",
            "iss": settings.auth_issuer,
            "aud": settings.auth_audience,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        }
        return jwt.encode(payload, priv_key, algorithm="EdDSA", headers={"kid": "ap-test-kid"})

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_jwt_verifier] = lambda: verifier
    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_passive_capture_lifecycle_backfill_disputes_inspections_and_rbac(ap_harness) -> None:
    client, db_path, make_jwt = ap_harness
    _seed_user(db_path, "ap-seller", "seller@ap.test", "private_seller")
    _seed_user(db_path, "ap-buyer", "buyer@ap.test", "buyer")
    _seed_user(db_path, "ap-admin", "admin@ap.test", "admin")

    seller_h = {"Authorization": f"Bearer {make_jwt('ap-seller')}"}
    buyer_h = {"Authorization": f"Bearer {make_jwt('ap-buyer')}"}
    admin_h = {"Authorization": f"Bearer {make_jwt('ap-admin')}"}

    # 1. Rascunho privado não gera snapshot/passagem/foto histórica
    draft = client.post(
        "/api/v1/autostudio/drafts",
        headers=seller_h,
        json={
            "title": "Toyota Corolla 2023",
            "manufactureYear": 2023,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "currentOdometerKm": 10000,
            "odometerUnit": "mi",
            "wizardPayload": {"odometerRaw": "10000", "odometerUnit": "mi"},
        },
    ).json()
    draft_id = draft["id"]
    vehicle_id = draft["vehicleId"]

    conn = sqlite3.connect(db_path)
    try:
        assert conn.execute("SELECT COUNT(*) FROM listing_snapshots").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM vehicle_commercial_passages").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM vehicle_photo_history").fetchone()[0] == 0
    finally:
        conn.close()

    # Upload foto normal + foto de avaria
    raw_png = _make_png()
    for step, extra in (
        ("front_left_34", {}),
        ("damages", {"damageType": "scratch", "damageNotes": "Risco leve para-choque"}),
    ):
        sess = client.post(
            "/api/v1/media/upload-sessions",
            headers=seller_h,
            json={
                "draftId": draft_id,
                "captureStepCode": step,
                "originalFilename": f"{step}.png",
                "mimeType": "image/png",
                "expectedByteSize": len(raw_png),
                **extra,
            },
        ).json()
        up = client.post(
            sess["uploadUrl"],
            headers=seller_h,
            data={"uploadToken": sess["uploadToken"], "autoApprove": "true"},
            files={"file": (f"{step}.png", raw_png, "image/png")},
        )
        assert up.status_code == 200

    # Resolve VIN e publica
    vin = "9BRBLWHE0N0654321"
    res_id = client.post(
        f"/api/v1/autostudio/drafts/{draft_id}/resolve-identity",
        headers=seller_h,
        json={"identifierType": "vin_iso17", "identifierValue": vin},
    )
    assert res_id.status_code == 200

    pub = client.post(
        "/api/v1/listings/publish",
        headers=seller_h,
        json={
            "draftId": draft_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "ap-pub-1",
            "amountMinor": 14500000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Corolla com histórico completo para teste Fase 3.",
            "termsAccepted": True,
        },
    )
    assert pub.status_code == 201, pub.text
    listing_id = pub.json()["summary"]["id"]

    # Valida captura passiva após publicação
    conn = sqlite3.connect(db_path)
    try:
        snap = conn.execute(
            "SELECT version, trigger_event, amount_minor "
            "FROM listing_snapshots WHERE listing_id = ?",
            (listing_id,),
        ).fetchone()
        assert snap == (1, "published", 14500000)

        passage = conn.execute(
            "SELECT status, end_reason FROM vehicle_commercial_passages WHERE listing_id = ?",
            (listing_id,),
        ).fetchone()
        assert passage == ("active", None)

        photos_cnt = conn.execute(
            "SELECT COUNT(*) FROM vehicle_photo_history WHERE listing_id = ?",
            (listing_id,),
        ).fetchone()[0]
        assert photos_cnt == 2

        dmg_cnt = conn.execute(
            "SELECT COUNT(*) FROM vehicle_damage_records WHERE vehicle_id = ?",
            (vehicle_id,),
        ).fetchone()[0]
        assert dmg_cnt == 1

        odo_row = conn.execute(
            "SELECT reading_km, raw_value, original_unit "
            "FROM odometer_records WHERE vehicle_id = ?",
            (vehicle_id,),
        ).fetchone()
        assert odo_row == (16093, 10000, "mi")
    finally:
        conn.close()

    # Elegibilidade antes de 2º evento/inspeção: insufficient_history (A8)
    elig_before = client.get(
        f"/api/v1/autopassport/vehicles/{vehicle_id}/eligibility", headers=buyer_h
    )
    assert elig_before.status_code == 200
    assert elig_before.json()["status"] == "insufficient_history"

    # 2. Alteração de status para 'withdrawn' fecha passagem sem marcar venda comprovada
    st = client.patch(
        f"/api/v1/marketplace/listings/{listing_id}/status",
        headers=seller_h,
        json={"status": "withdrawn"},
    )
    assert st.status_code == 200

    conn = sqlite3.connect(db_path)
    try:
        snaps = conn.execute(
            "SELECT version, trigger_event, status FROM listing_snapshots"
            " WHERE listing_id = ? ORDER BY version ASC",
            (listing_id,),
        ).fetchall()
        assert snaps == [(1, "published", "published"), (2, "status_changed", "withdrawn")]

        passage_after = conn.execute(
            "SELECT status, end_reason FROM vehicle_commercial_passages WHERE listing_id = ?",
            (listing_id,),
        ).fetchone()
        assert passage_after == ("closed", "withdrawn")
    finally:
        conn.close()

    # 3. Inspeção técnica com medições (buyer -> 403; admin -> 201)
    insp_payload = {
        "vehicleId": vehicle_id,
        "inspectionType": "paint_tires",
        "countryCode": "BR",
        "odometerKm": 16200,
        "summary": "Inspeção de pintura e sulco de pneus concluída.",
        "measurements": [
            {
                "componentKey": "panel_hood_paint",
                "metricType": "paint_thickness",
                "measuredValue": "118",
                "unit": "um",
                "equipment": "Medidor ultrassônico",
            },
            {
                "componentKey": "tire_front_left_tread",
                "metricType": "tire_tread",
                "measuredValue": "5.4",
                "unit": "mm",
            },
        ],
    }
    assert (
        client.post(
            "/api/v1/autopassport/inspections", headers=buyer_h, json=insp_payload
        ).status_code
        == 403
    )
    insp_ok = client.post("/api/v1/autopassport/inspections", headers=admin_h, json=insp_payload)
    assert insp_ok.status_code == 201, insp_ok.text
    assert len(insp_ok.json()["measurements"]) == 2

    # Agora elegível (<= 10 anos + inspeção documentada + 2 leituras km)
    elig_after = client.get(
        f"/api/v1/autopassport/vehicles/{vehicle_id}/eligibility", headers=buyer_h
    ).json()
    assert elig_after["eligible"] is True
    assert elig_after["status"] == "eligible"

    # 4. RBAC admin endpoints: buyer recebe 403; admin consulta por VIN via POST (sem expor VIN)
    assert client.get("/api/v1/admin/autopassport/overview", headers=buyer_h).status_code == 403
    overview = client.get("/api/v1/admin/autopassport/overview", headers=admin_h)
    assert overview.status_code == 200
    ov_json = overview.json()
    assert ov_json["totalSnapshotsCount"] >= 2
    assert isinstance(ov_json.get("metrics"), dict)
    assert ov_json["metrics"]["totalDraftsCount"] >= 1
    assert ov_json["metrics"]["totalVehiclesCount"] >= 1
    assert ov_json["metrics"]["totalInspectionsCount"] >= 1
    assert ov_json["metrics"]["publishedListingsCount"] == 0
    assert ov_json["metrics"]["totalPhotoHistoryCount"] >= 1
    assert ov_json["metrics"]["totalReportsGeneratedCount"] >= 0
    assert ov_json["metrics"]["totalAcquisitionsEvaluatedCount"] >= 0

    lookup = client.post(
        "/api/v1/admin/autopassport/lookup",
        headers=admin_h,
        json={"query": vin},
    )
    assert lookup.status_code == 200, lookup.text
    assert lookup.json()["vehicle"]["id"] == vehicle_id
    assert vin not in lookup.text

    # 5. Contestação e resolução versionada (preserva registro original)
    event_id = lookup.json()["historyEvents"][0]["id"]
    dispute = client.post(
        "/api/v1/autopassport/disputes",
        headers=seller_h,
        json={
            "vehicleId": vehicle_id,
            "targetType": "history_event",
            "targetId": event_id,
            "reason": "Solicito ajuste descritivo da observação comercial.",
        },
    )
    assert dispute.status_code == 201
    dispute_id = dispute.json()["id"]

    resolved = client.post(
        f"/api/v1/admin/autopassport/disputes/{dispute_id}/resolve",
        headers=admin_h,
        json={
            "decision": "approved_corrected",
            "resolutionNotes": "Ajuste confirmado e registrado em novo evento.",
        },
    )
    assert resolved.status_code == 200
    assert resolved.json()["supersedingEventId"] is not None

    conn = sqlite3.connect(db_path)
    try:
        old_status = conn.execute(
            "SELECT status FROM vehicle_history_events WHERE id = ?", (event_id,)
        ).fetchone()[0]
        assert old_status == "superseded"
        new_evt = conn.execute(
            "SELECT supersedes_event_id FROM vehicle_history_events WHERE id = ?",
            (resolved.json()["supersedingEventId"],),
        ).fetchone()[0]
        assert new_evt == event_id
    finally:
        conn.close()


def test_eligibility_10_year_rule_and_idempotent_backfill(ap_harness) -> None:
    _client, db_path, _make_jwt = ap_harness
    _seed_user(db_path, "bf-user", "bf@ap.test", "private_seller")
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")

    conn = libsql.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(
            "INSERT OR IGNORE INTO markets (code, name, default_steering, unit_system)"
            " VALUES ('BR', 'Brasil', 'LHD', 'metric')"
        )
        # Veículo 2016 (10 anos em 2026) -> elegível com >= 2 leituras km
        conn.execute(
            """
            INSERT INTO vehicles (
                id, owner_user_id, manufacture_year, model_year, origin_market_code,
                sale_country_code, steering_position, steering_conversion_status,
                status, created_at, updated_at
            ) VALUES ('veh-2016', 'bf-user', 2016, 2017, 'BR', 'BR', 'LHD', 'original',
                      'registered', ?, ?)
            """,
            (now_iso, now_iso),
        )
        # Veículo 2015 (11 anos em 2026) -> inelegível mesmo com muitas leituras
        conn.execute(
            """
            INSERT INTO vehicles (
                id, owner_user_id, manufacture_year, model_year, origin_market_code,
                sale_country_code, steering_position, steering_conversion_status,
                status, created_at, updated_at
            ) VALUES ('veh-2015', 'bf-user', 2015, 2016, 'BR', 'BR', 'LHD', 'original',
                      'registered', ?, ?)
            """,
            (now_iso, now_iso),
        )
        for vid in ("veh-2016", "veh-2015"):
            for idx, km in enumerate((20000, 45000)):
                conn.execute(
                    """
                    INSERT INTO odometer_records (
                        id, vehicle_id, recorded_by_user_id, reading_km, recorded_at,
                        evidence_level, source_label, rollback_review_flagged, created_at
                    ) VALUES (?, ?, 'bf-user', ?, ?, 'declared', 'test', 0, ?)
                    """,
                    (f"odo-{vid}-{idx}", vid, km, now_iso, now_iso),
                )

        # Anúncio legado sem snapshot para testar backfill idempotente
        conn.execute(
            """
            INSERT INTO listing_drafts (
                id, vehicle_id, owner_user_id, title, status, currency_code,
                auto_saved_at, created_at, updated_at
            ) VALUES (
                'draft-leg', 'veh-2016', 'bf-user', 'Civic 2016 Legado',
                'published', 'BRL', ?, ?, ?
            )
            """,
            (now_iso, now_iso, now_iso),
        )
        conn.execute(
            """
            INSERT INTO listings (
                id, draft_id, vehicle_id, owner_user_id, seller_profile_type, slug,
                title, description, status, country_code, region_label, city,
                approximate_location_only, accepts_exchange, published_at, created_at, updated_at
            ) VALUES ('lst-leg', 'draft-leg', 'veh-2016', 'bf-user', 'private_seller',
                      'civic-2016-legado', 'Civic 2016 Legado', 'Desc legado', 'published',
                      'BR', 'Centro', 'Curitiba', 1, 0, ?, ?, ?)
            """,
            (now_iso, now_iso, now_iso),
        )
        conn.execute(
            """
            INSERT INTO listing_prices (
                id, listing_id, amount_minor, currency_code, is_current, recorded_at
            ) VALUES ('lp-leg', 'lst-leg', 7900000, 'BRL', 1, ?)
            """,
            (now_iso,),
        )
        conn.commit()

        r16 = evaluate_autoreport_eligibility(conn, "veh-2016", reference_year=2026)
        assert r16.eligible is True
        assert r16.vehicle_age_years == 10

        r15 = evaluate_autoreport_eligibility(conn, "veh-2015", reference_year=2026)
        assert r15.eligible is False
        assert r15.status == "ineligible_age_over_limit"
        assert r15.vehicle_age_years == 11

        svc = AutoPassportCaptureService(conn)
        first = svc.backfill_legacy_listings()
        assert first["listingsProcessed"] == 1
        assert first["snapshots"] == 1
        assert first["passages"] == 1

        second = svc.backfill_legacy_listings()
        assert second["listingsProcessed"] == 0
        assert second["snapshots"] == 0
        assert second["passages"] == 0
    finally:
        conn.close()


def test_repaired_damage_before_after_consolidates_into_single_passport_record(
    ap_harness,
) -> None:
    """Publicar anúncio com par Antes/Depois reparado grava 1 registro consolidado no histórico."""
    client, db_path, make_jwt = ap_harness
    _seed_user(db_path, "rep-seller", "rep-seller@example.com", "private_seller")
    _seed_user(db_path, "rep-admin", "rep-admin@example.com", "admin")
    seller_h = {"Authorization": f"Bearer {make_jwt('rep-seller')}"}
    admin_h = {"Authorization": f"Bearer {make_jwt('rep-admin')}"}

    created = client.post(
        "/api/v1/autostudio/drafts",
        headers=seller_h,
        json={
            "title": "Civic Reparado Antes Depois",
            "manufactureYear": 2023,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "currentOdometerKm": 32000,
            "odometerUnit": "km",
        },
    )
    assert created.status_code == 201
    draft_id = created.json()["id"]
    vehicle_id = created.json()["vehicleId"]

    img = Image.new("RGB", (240, 160), color=(200, 205, 210))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_png = buf.getvalue()

    def _upload_step(step_code: str, **extra) -> None:
        body = {
            "draftId": draft_id,
            "captureStepCode": step_code,
            "originalFilename": f"{step_code}.png",
            "mimeType": "image/png",
            "expectedByteSize": len(raw_png),
            **extra,
        }
        sess = client.post("/api/v1/media/upload-sessions", headers=seller_h, json=body)
        assert sess.status_code == 201, sess.text
        sj = sess.json()
        up = client.post(
            sj["uploadUrl"],
            headers=seller_h,
            data={"uploadToken": sj["uploadToken"], "autoApprove": "true"},
            files={"file": (f"{step_code}.png", raw_png, "image/png")},
        )
        assert up.status_code == 200, up.text

    _upload_step("front_left_34")
    _upload_step(
        "damages",
        damageType="dent",
        damageNotes="Amassado leve no para-lama reparado",
        damageRepaired=True,
        damagePhotoStage="before",
        damageGroupId="grp-fender-1",
    )
    _upload_step(
        "damages",
        damageType="dent",
        damageNotes="Amassado leve no para-lama reparado",
        damageRepaired=True,
        damagePhotoStage="after",
        damageGroupId="grp-fender-1",
    )

    vin = "9BRBLWHE0N0777888"
    assert (
        client.post(
            f"/api/v1/autostudio/drafts/{draft_id}/resolve-identity",
            headers=seller_h,
            json={"identifierType": "vin_iso17", "identifierValue": vin},
        ).status_code
        == 200
    )

    pub = client.post(
        "/api/v1/listings/publish",
        headers=seller_h,
        json={
            "draftId": draft_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "ap-rep-pub-1",
            "amountMinor": 13900000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Civic com histórico de reparo antes e depois.",
            "termsAccepted": True,
        },
    )
    assert pub.status_code == 201, pub.text

    conn = sqlite3.connect(db_path)
    try:
        rows = conn.execute(
            """
            SELECT damage_group_id, is_repaired, status,
                   before_photo_history_id, after_photo_history_id
            FROM vehicle_damage_records
            WHERE vehicle_id = ?
            """,
            (vehicle_id,),
        ).fetchall()
        assert len(rows) == 1
        dmg_group_id, is_repaired, status, before_id, after_id = rows[0]
        assert dmg_group_id == "grp-fender-1"
        assert is_repaired == 1
        assert status == "historical_repair"
        assert before_id is not None
        assert after_id is not None
        assert before_id != after_id
    finally:
        conn.close()

    lookup = client.post(
        "/api/v1/admin/autopassport/lookup",
        headers=admin_h,
        json={"query": vin, "identifierType": "vin_iso17"},
    )
    assert lookup.status_code == 200, lookup.text
    damages = lookup.json()["damageRecords"]
    assert len(damages) == 1
    assert damages[0]["damageGroupId"] == "grp-fender-1"
    assert damages[0]["isRepaired"] is True
    assert damages[0]["beforePhotoHistoryId"] is not None
    assert damages[0]["afterPhotoHistoryId"] is not None


def test_published_listing_links_maintenance_documents_to_autopassport(
    ap_harness,
) -> None:
    """Documentos anexados no Passo 3 são vinculados ao anúncio e visíveis no AutoPassport."""
    client, db_path, make_jwt = ap_harness
    _seed_user(db_path, "docs-seller", "docs-seller@example.com", "private_seller")
    _seed_user(db_path, "docs-admin", "docs-admin@example.com", "admin")
    seller_h = {"Authorization": f"Bearer {make_jwt('docs-seller')}"}
    admin_h = {"Authorization": f"Bearer {make_jwt('docs-admin')}"}

    created = client.post(
        "/api/v1/autostudio/drafts",
        headers=seller_h,
        json={
            "title": "Corolla Com Manual PDF",
            "manufactureYear": 2023,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "currentOdometerKm": 28000,
            "odometerUnit": "km",
        },
    )
    assert created.status_code == 201
    draft_id = created.json()["id"]

    img = Image.new("RGB", (240, 160), color=(200, 205, 210))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_png = buf.getvalue()

    sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=seller_h,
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
            headers=seller_h,
            data={"uploadToken": sess["uploadToken"], "autoApprove": "true"},
            files={"file": ("front.png", raw_png, "image/png")},
        ).status_code
        == 200
    )

    # Anexa PDF de revisão no rascunho
    pdf_bytes = b"%PDF-1.4\n%test\n%%EOF\n"
    up_doc = client.post(
        f"/api/v1/autostudio/drafts/{draft_id}/documents",
        headers=seller_h,
        data={"documentCategory": "maintenance_receipt", "notes": "Revisão 20k"},
        files={"file": ("revisao-20k.pdf", pdf_bytes, "application/pdf")},
    )
    assert up_doc.status_code == 201, up_doc.text

    vin = "9BRBLWHE0N0333444"
    assert (
        client.post(
            f"/api/v1/autostudio/drafts/{draft_id}/resolve-identity",
            headers=seller_h,
            json={"identifierType": "vin_iso17", "identifierValue": vin},
        ).status_code
        == 200
    )

    pub = client.post(
        "/api/v1/listings/publish",
        headers=seller_h,
        json={
            "draftId": draft_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "ap-docs-pub-1",
            "amountMinor": 14100000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Corolla com comprovante de revisão em PDF.",
            "hasServiceRecords": True,
            "termsAccepted": True,
        },
    )
    assert pub.status_code == 201, pub.text
    listing_id = pub.json()["summary"]["id"]

    # Detalhe público reflete contagem de documentos anexados
    detail = client.get(f"/api/v1/marketplace/listings/{listing_id}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["maintenanceDocumentsCount"] == 1

    # Lookup admin AutoPassport lista o documento + evento de histórico
    lookup = client.post(
        "/api/v1/admin/autopassport/lookup",
        headers=admin_h,
        json={"query": vin, "identifierType": "vin_iso17"},
    )
    assert lookup.status_code == 200, lookup.text
    body = lookup.json()
    assert len(body["documents"]) == 1
    assert body["documents"][0]["listingId"] == listing_id
    assert body["documents"][0]["originalFilename"] == "revisao-20k.pdf"
    assert any(e["eventType"] == "maintenance_document_attached" for e in body["historyEvents"])
