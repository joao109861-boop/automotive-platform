"""Testes AutoStudio (Etapa 05): upload, EXIF, créditos, showroom, moderação e pré-venda."""

from __future__ import annotations

import hashlib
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
    db_path: Path, user_id: str, email: str, *, admin: bool = False
) -> str:
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    veh_id = f"veh-{user_id}"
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
            "INSERT OR IGNORE INTO markets (code, name, default_steering, unit_system)"
            " VALUES ('BR', 'Brasil', 'LHD', 'metric')"
        )
        conn.execute(
            "INSERT INTO vehicles (id, configuration_id, owner_user_id, organization_id,"
            " manufacture_year, model_year, origin_market_code, sale_country_code,"
            " steering_position, steering_conversion_status, exterior_color,"
            " current_odometer_km, status, created_at, updated_at)"
            " VALUES (?, NULL, ?, NULL, 2022, 2023, 'BR', 'BR', 'LHD', 'original',"
            " 'Cinza Grafite', 38000, 'registered', ?, ?)",
            (veh_id, user_id, now_iso, now_iso),
        )
        if admin:
            conn.execute(
                "INSERT INTO profiles (id, user_id, profile_type, status, display_name,"
                " country_code, preferred_locale, created_at, updated_at)"
                " VALUES (?, ?, 'admin', 'active', 'Admin', 'BR', 'pt-BR', ?, ?)",
                (f"prof-admin-{user_id}", user_id, now_iso, now_iso),
            )
        conn.commit()
    finally:
        conn.close()
    return veh_id


def _build_vehicle_jpeg_with_exif() -> bytes:
    img = Image.new("RGB", (320, 200), (235, 238, 242))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([50, 68, 270, 160], radius=12, fill=(40, 44, 49))
    draw.rectangle([90, 48, 230, 80], fill=(70, 80, 92))
    # Defeito real preservável na lateral do veículo
    draw.line([(125, 108), (155, 108)], fill=(215, 92, 40), width=4)
    # Placa padrão na parte inferior central
    draw.rectangle([126, 138, 194, 152], fill=(248, 248, 248))

    buf = io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "SensitivePhoneMaker"
    img.save(buf, format="JPEG", quality=92, exif=exif)
    return buf.getvalue()


@pytest.fixture()
def studio_harness(tmp_path: Path):
    db_path = tmp_path / "autostudio.db"
    _apply_migrations(db_path)

    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "studio-test-key"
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
            headers={"kid": "studio-test-key"},
        )

    with TestClient(app) as client:
        yield client, db_path, make_jwt


def test_autostudio_upload_credits_idempotency_refund_and_preservation(studio_harness) -> None:
    client, db_path, make_jwt = studio_harness
    veh_a = _seed_user_and_vehicle(db_path, "seller-a", "sellera@example.com")
    _seed_user_and_vehicle(db_path, "intruder-b", "intruderb@example.com")
    headers_a = {"Authorization": f"Bearer {make_jwt('seller-a')}"}
    headers_b = {"Authorization": f"Bearer {make_jwt('intruder-b')}"}

    # 9 templates e 16 passos guiados
    templates = client.get("/api/v1/showrooms/templates?bodyStyle=suv").json()
    steps = client.get("/api/v1/media/capture-steps").json()
    assert len(templates) == 9
    assert len(steps) == 16

    # Cria rascunho vinculado ao veículo
    draft_res = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers_a,
        json={
            "vehicleId": veh_a,
            "title": "Rascunho AutoStudio Teste",
            "askingPriceMinor": 14500000,
            "currencyCode": "BRL",
        },
    )
    assert draft_res.status_code == 201
    draft_id = draft_res.json()["id"]

    # Publicação direta deve ser bloqueada na Etapa 05 (422)
    pub_attempt = client.patch(
        f"/api/v1/autostudio/drafts/{draft_id}",
        headers=headers_a,
        json={"status": "published"},
    )
    assert pub_attempt.status_code == 422

    # Sessão de upload rejeita spoofing (arquivo texto falso com mime image/jpeg)
    bad_sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers_a,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "fake.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": 128,
        },
    ).json()
    bad_upload = client.post(
        bad_sess["uploadUrl"],
        headers=headers_a,
        data={"uploadToken": bad_sess["uploadToken"], "plateDetected": "true"},
        files={"file": ("fake.jpg", b"<html>fake-payload</html>", "image/jpeg")},
    )
    assert bad_upload.status_code == 422

    # Upload válido com EXIF sensível e placa visível
    raw_jpg = _build_vehicle_jpeg_with_exif()
    good_sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers_a,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "corolla.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
        },
    ).json()
    good_upload = client.post(
        good_sess["uploadUrl"],
        headers=headers_a,
        data={
            "uploadToken": good_sess["uploadToken"],
            "plateDetected": "true",
            "vehiclesOfferedForSale": "1",
        },
        files={"file": ("corolla.jpg", raw_jpg, "image/jpeg")},
    )
    assert good_upload.status_code == 200
    asset = good_upload.json()
    assert asset["exifStripped"] is True
    assert len(asset["versions"]) == 2
    priv_ver = next(v for v in asset["versions"] if v["versionKind"] == "original_private")
    anon_ver = next(
        v for v in asset["versions"] if v["versionKind"] == "public_original_anonymized"
    )
    assert anon_ver["plateAnonymized"] is True

    # Ajuste manual posterior da tarja da placa salva bbox e regenera versão anonimizada
    plate_patch = client.patch(
        f"/api/v1/autostudio/media/assets/{asset['id']}/plate",
        headers=headers_a,
        json={"plateDetected": True, "plateBbox": [0.22, 0.55, 0.42, 0.65]},
    )
    assert plate_patch.status_code == 200
    assert plate_patch.json()["plateBbox"] == [0.22, 0.55, 0.42, 0.65]
    # IDOR: usuário B não pode alterar a tarja da foto do usuário A
    assert (
        client.patch(
            f"/api/v1/autostudio/media/assets/{asset['id']}/plate",
            headers=headers_b,
            json={"plateDetected": False, "plateBbox": None},
        ).status_code
        == 403
    )

    # EXIF foi removido no cofre privado e usuário B (IDOR) não pode acessar nem original nem draft
    priv_bytes = client.get(priv_ver["contentUrl"], headers=headers_a)
    assert priv_bytes.status_code == 200
    with Image.open(io.BytesIO(priv_bytes.content)) as stored_img:
        assert len(stored_img.getexif()) == 0
    assert client.get(priv_ver["contentUrl"], headers=headers_b).status_code == 403
    assert client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers_b).status_code == 403

    # Orçamento explícito antes de processar (25 créditos iniciais -> custo 2)
    quote = client.post(
        "/api/v1/jobs/quote",
        headers=headers_a,
        json={
            "draftId": draft_id,
            "mediaAssetId": asset["id"],
            "jobType": "showroom_compose",
            "templateId": "tpl-neutral-studio",
        },
    ).json()
    assert quote["quotedCredits"] == 2
    assert quote["availableCredits"] == 25
    assert quote["sufficient"] is True

    # Idempotência de criação de job: duas chamadas com mesma chave reservam apenas 1x
    job_payload = {
        "draftId": draft_id,
        "mediaAssetId": asset["id"],
        "jobType": "showroom_compose",
        "templateId": "tpl-neutral-studio",
        "idempotencyKey": "idem-showroom-1",
        "simulateFailure": False,
    }
    j1 = client.post("/api/v1/jobs", headers=headers_a, json=job_payload)
    j2 = client.post("/api/v1/jobs", headers=headers_a, json=job_payload)
    assert j1.status_code == 201
    assert j2.status_code == 201
    assert j1.json()["id"] == j2.json()["id"]

    acct_after_reserve = client.get("/api/v1/credits/account", headers=headers_a).json()
    assert acct_after_reserve["availableCredits"] == 23
    assert acct_after_reserve["reservedCredits"] == 2

    # Execução com sucesso confirma débito e preserva carroceria (>= 99.5%)
    run_ok = client.post(f"/api/v1/jobs/{j1.json()['id']}/run", headers=headers_a)
    assert run_ok.status_code == 200
    assert run_ok.json()["status"] == "succeeded"
    showroom_ver_id = run_ok.json()["resultVersionId"]
    acct_after_debit = client.get("/api/v1/credits/account", headers=headers_a).json()
    assert acct_after_debit["availableCredits"] == 23
    assert acct_after_debit["reservedCredits"] == 0

    # Falha técnica simulada deve restituir 100% dos créditos reservados
    fail_job = client.post(
        "/api/v1/jobs",
        headers=headers_a,
        json={
            "draftId": draft_id,
            "mediaAssetId": asset["id"],
            "jobType": "showroom_compose",
            "templateId": "tpl-luxury-showroom",
            "idempotencyKey": "idem-showroom-fail",
            "simulateFailure": True,
        },
    ).json()
    acct_during_fail = client.get("/api/v1/credits/account", headers=headers_a).json()
    assert acct_during_fail["availableCredits"] == 21
    assert acct_during_fail["reservedCredits"] == 2

    run_fail = client.post(f"/api/v1/jobs/{fail_job['id']}/run", headers=headers_a)
    assert run_fail.status_code == 200
    assert run_fail.json()["status"] == "failed"
    acct_after_refund = client.get("/api/v1/credits/account", headers=headers_a).json()
    assert acct_after_refund["availableCredits"] == 23
    assert acct_after_refund["reservedCredits"] == 0

    # Aprovação do anunciante promove versões públicas e marca rascunho ready
    app_res = client.post(
        "/api/v1/media/approvals",
        headers=headers_a,
        json={
            "draftId": draft_id,
            "mediaVersionIds": [anon_ver["id"], showroom_ver_id],
            "decision": "approved",
        },
    )
    assert app_res.status_code == 200
    detail = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers_a).json()
    assert detail["draft"]["status"] == "ready"
    showroom_ver = next(
        v
        for a in detail["assets"]
        for v in a["versions"]
        if v["id"] == showroom_ver_id
    )
    assert showroom_ver["vehiclePreservationScore"] >= 9950
    assert showroom_ver["storageScope"] == "public_approved"


def test_moderation_multi_vehicle_admin_review_and_presale_report(studio_harness) -> None:
    client, db_path, make_jwt = studio_harness
    veh_a = _seed_user_and_vehicle(db_path, "seller-mod", "sellermod@example.com")
    _seed_user_and_vehicle(db_path, "admin-mod", "adminmod@example.com", admin=True)
    headers_seller = {"Authorization": f"Bearer {make_jwt('seller-mod')}"}
    headers_admin = {"Authorization": f"Bearer {make_jwt('admin-mod')}"}

    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers_seller,
        json={"vehicleId": veh_a, "title": "Teste Moderação e Pré-Venda"},
    ).json()["id"]

    raw_jpg = _build_vehicle_jpeg_with_exif()
    sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers_seller,
        json={
            "draftId": draft_id,
            "captureStepCode": "front",
            "originalFilename": "two-cars.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
        },
    ).json()
    up = client.post(
        sess["uploadUrl"],
        headers=headers_seller,
        data={
            "uploadToken": sess["uploadToken"],
            "plateDetected": "true",
            "vehiclesOfferedForSale": "2",
        },
        files={"file": ("two-cars.jpg", raw_jpg, "image/jpeg")},
    )
    assert up.status_code == 200
    assert up.json()["moderationStatus"] == "split_suggested"

    cases = client.get(
        f"/api/v1/moderation/cases?draftId={draft_id}", headers=headers_seller
    ).json()
    assert len(cases) == 1
    case_id = cases[0]["id"]
    assert cases[0]["caseType"] == "multi_vehicle_detected"

    # Vendedor não pode revisar caso de moderação (403); admin pode (200)
    forbidden = client.post(
        f"/api/v1/moderation/cases/{case_id}/review",
        headers=headers_seller,
        json={"decision": "resolved", "reviewNotes": "Tentativa autoaprovação"},
    )
    assert forbidden.status_code == 403

    reviewed = client.post(
        f"/api/v1/moderation/cases/{case_id}/review",
        headers=headers_admin,
        json={"decision": "resolved", "reviewNotes": "Unidade principal confirmada."},
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["status"] == "resolved"

    # Relatório pré-venda F1: disclaimer explícito, amostra insuficiente e dispensa opcional
    report_res = client.post(
        f"/api/v1/presale/drafts/{draft_id}/report",
        headers=headers_seller,
    )
    assert report_res.status_code == 201
    report = report_res.json()
    assert report["priceGuidanceStatus"] == "insufficient_sample"
    assert report["priceSampleSize"] == 0
    assert report["priceMinMinor"] is None
    assert "diagnóstico mecânico" in report["disclaimerText"].lower()
    detailing_rec = next(
        r for r in report["recommendations"] if r["category"] == "interior_detailing"
    )
    dismissed = client.patch(
        f"/api/v1/presale/recommendations/{detailing_rec['id']}",
        headers=headers_seller,
        json={"status": "dismissed"},
    )
    assert dismissed.status_code == 200
    assert dismissed.json()["status"] == "dismissed"


def test_expired_drafts_purged_after_48h_with_unreferenced_vehicle(studio_harness) -> None:
    client, db_path, make_jwt = studio_harness
    veh_expired = _seed_user_and_vehicle(db_path, "exp-user", "exp@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('exp-user')}"}

    # 1. Rascunho que vai expirar (>48h) com veículo sem outra referência
    expired_res = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_expired, "title": "Rascunho Expirado"},
    )
    assert expired_res.status_code == 201
    expired_draft = expired_res.json()
    assert "expiresAt" in expired_draft and expired_draft["expiresAt"]
    expired_id = expired_draft["id"]

    # 2. Segundo veículo com rascunho recente (<48h) — deve permanecer
    fresh_veh_res = client.post(
        "/api/v1/vehicles",
        headers=headers,
        json={
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "original",
            "currentOdometerKm": 22000,
        },
    )
    assert fresh_veh_res.status_code == 201
    fresh_veh_id = fresh_veh_res.json()["id"]
    fresh_draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": fresh_veh_id, "title": "Rascunho Recente"},
    ).json()["id"]

    # 3. Envelhece o primeiro rascunho para 50 horas atrás
    old_iso = (datetime.now(UTC) - timedelta(hours=50)).isoformat().replace("+00:00", "Z")
    conn = libsql.connect(str(db_path))
    try:
        conn.execute(
            "UPDATE listing_drafts SET created_at = ?, updated_at = ? WHERE id = ?",
            (old_iso, old_iso, expired_id),
        )
        conn.commit()
    finally:
        conn.close()

    # 4. Listar rascunhos aciona a limpeza automática
    drafts_after = client.get("/api/v1/autostudio/drafts", headers=headers).json()
    draft_ids_after = [d["id"] for d in drafts_after]
    assert expired_id not in draft_ids_after
    assert fresh_draft_id in draft_ids_after

    # Veículo sem outra referência foi eliminado; veículo recente continua
    veh_ids_after = [v["id"] for v in client.get("/api/v1/vehicles", headers=headers).json()]
    assert veh_expired not in veh_ids_after
    assert fresh_veh_id in veh_ids_after

    # Endpoint explícito de limpeza retorna 0 pois já foi limpo
    cleanup_res = client.post("/api/v1/autostudio/drafts/cleanup-expired", headers=headers)
    assert cleanup_res.status_code == 200
    assert cleanup_res.json() == {"purgedDrafts": 0, "purgedVehicles": 0}


def test_delete_draft_removes_orphan_vehicle_and_blocks_idor(studio_harness) -> None:
    client, db_path, make_jwt = studio_harness
    veh_orphan = _seed_user_and_vehicle(db_path, "del-owner", "delowner@example.com")
    _seed_user_and_vehicle(db_path, "del-other", "delother@example.com")
    headers_owner = {"Authorization": f"Bearer {make_jwt('del-owner')}"}
    headers_other = {"Authorization": f"Bearer {make_jwt('del-other')}"}

    # 1. Rascunho órfão — ao apagar, remove o veículo também
    d_orphan = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers_owner,
        json={"vehicleId": veh_orphan, "title": "Rascunho Órfão"},
    ).json()["id"]

    # IDOR: outro usuário recebe 403
    assert (
        client.delete(f"/api/v1/autostudio/drafts/{d_orphan}", headers=headers_other).status_code
        == 403
    )

    del_ok = client.delete(f"/api/v1/autostudio/drafts/{d_orphan}", headers=headers_owner)
    assert del_ok.status_code == 200
    assert del_ok.json() == {"deletedDraftId": d_orphan, "deletedVehicle": True}
    assert veh_orphan not in [
        v["id"] for v in client.get("/api/v1/vehicles", headers=headers_owner).json()
    ]

    # 2. Veículo com 2 rascunhos — apagar 1 preserva o veículo
    veh_shared = client.post(
        "/api/v1/vehicles",
        headers=headers_owner,
        json={
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "steeringPosition": "LHD",
            "steeringConversionStatus": "original",
            "currentOdometerKm": 15000,
        },
    ).json()["id"]
    d1 = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers_owner,
        json={"vehicleId": veh_shared, "title": "Rascunho 1"},
    ).json()["id"]
    d2 = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers_owner,
        json={"vehicleId": veh_shared, "title": "Rascunho 2"},
    ).json()["id"]

    del_shared = client.delete(f"/api/v1/autostudio/drafts/{d1}", headers=headers_owner)
    assert del_shared.status_code == 200
    assert del_shared.json() == {"deletedDraftId": d1, "deletedVehicle": False}
    assert veh_shared in [
        v["id"] for v in client.get("/api/v1/vehicles", headers=headers_owner).json()
    ]
    assert d2 in [
        d["id"] for d in client.get("/api/v1/autostudio/drafts", headers=headers_owner).json()
    ]


def test_unique_angle_replacement_damages_and_delete(studio_harness) -> None:
    client, db_path, make_jwt = studio_harness
    veh_id = _seed_user_and_vehicle(db_path, "seller-dup", "sellerdup@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('seller-dup')}"}
    raw_jpg = _build_vehicle_jpeg_with_exif()

    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": "Teste ângulo único e avarias"},
    ).json()["id"]

    # 1. Primeiro upload em front_left_34 -> ok
    s1 = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "front1.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
        },
    ).json()
    u1 = client.post(
        s1["uploadUrl"],
        headers=headers,
        data={"uploadToken": s1["uploadToken"], "plateDetected": "true"},
        files={"file": ("front1.jpg", raw_jpg, "image/jpeg")},
    )
    assert u1.status_code == 200
    asset1 = u1.json()

    # Aprova foto para deixar rascunho em 'ready'
    anon1 = next(
        v["id"] for v in asset1["versions"] if v["versionKind"] == "public_original_anonymized"
    )
    assert (
        client.post(
            "/api/v1/media/approvals",
            headers=headers,
            json={"draftId": draft_id, "mediaVersionIds": [anon1], "decision": "approved"},
        ).status_code
        == 200
    )
    detail = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()
    assert detail["draft"]["status"] == "ready"

    # 2. Segundo upload em front_left_34 SEM replaceExisting -> 422
    dup_blocked = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "front2.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
        },
    )
    assert dup_blocked.status_code == 422

    # 3. Segundo upload em front_left_34 COM replaceExisting=True -> substitui e reverte 'ready'
    s2 = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "front2.jpg",
            "mimeType": "image/jpeg",
            "expectedByteSize": len(raw_jpg),
            "replaceExisting": True,
        },
    )
    assert s2.status_code == 201
    s2_json = s2.json()
    u2 = client.post(
        s2_json["uploadUrl"],
        headers=headers,
        data={"uploadToken": s2_json["uploadToken"], "plateDetected": "true"},
        files={"file": ("front2.jpg", raw_jpg, "image/jpeg")},
    )
    assert u2.status_code == 200
    asset2 = u2.json()
    assert asset2["id"] != asset1["id"]

    detail_after_replace = client.get(
        f"/api/v1/autostudio/drafts/{draft_id}", headers=headers
    ).json()
    fl_assets = [
        a for a in detail_after_replace["assets"] if a["captureStepCode"] == "front_left_34"
    ]
    assert len(fl_assets) == 1
    assert fl_assets[0]["id"] == asset2["id"]
    assert detail_after_replace["draft"]["status"] == "in_preparation"

    # 4. Múltiplos uploads em 'damages' com tipo e observação
    for idx, (dtype, note) in enumerate(
        [("scratch", "Para-choque dianteiro"), ("dent", "Porta traseira direita")]
    ):
        sd = client.post(
            "/api/v1/media/upload-sessions",
            headers=headers,
            json={
                "draftId": draft_id,
                "captureStepCode": "damages",
                "originalFilename": f"dmg{idx}.jpg",
                "mimeType": "image/jpeg",
                "expectedByteSize": len(raw_jpg),
                "damageType": dtype,
                "damageNotes": note,
            },
        )
        assert sd.status_code == 201
        sd_json = sd.json()
        ud = client.post(
            sd_json["uploadUrl"],
            headers=headers,
            data={"uploadToken": sd_json["uploadToken"], "plateDetected": "false"},
            files={"file": (f"dmg{idx}.jpg", raw_jpg, "image/jpeg")},
        )
        assert ud.status_code == 200
        assert ud.json()["damageType"] == dtype
        assert ud.json()["damageNotes"] == note

    detail_dmg = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()
    dmg_assets = [a for a in detail_dmg["assets"] if a["captureStepCode"] == "damages"]
    assert len(dmg_assets) == 2

    # 5. Rejeitar última aprovada reverte 'ready' -> 'in_preparation';
    # reaprovar e excluir o asset também reverte 'ready' -> 'in_preparation'
    anon2 = next(
        v["id"] for v in asset2["versions"] if v["versionKind"] == "public_original_anonymized"
    )
    assert (
        client.post(
            "/api/v1/media/approvals",
            headers=headers,
            json={"draftId": draft_id, "mediaVersionIds": [anon2], "decision": "approved"},
        ).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()["draft"][
            "status"
        ]
        == "ready"
    )
    assert (
        client.post(
            "/api/v1/media/approvals",
            headers=headers,
            json={"draftId": draft_id, "mediaVersionIds": [anon2], "decision": "rejected"},
        ).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()["draft"][
            "status"
        ]
        == "in_preparation"
    )
    assert (
        client.post(
            "/api/v1/media/approvals",
            headers=headers,
            json={"draftId": draft_id, "mediaVersionIds": [anon2], "decision": "approved"},
        ).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()["draft"][
            "status"
        ]
        == "ready"
    )

    del_res = client.delete(f"/api/v1/autostudio/media/assets/{asset2['id']}", headers=headers)
    assert del_res.status_code == 200
    assert del_res.json() == {
        "deletedAssetId": asset2["id"],
        "draftId": draft_id,
        "draftStatus": "in_preparation",
    }
    remaining = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()[
        "assets"
    ]
    assert asset2["id"] not in [a["id"] for a in remaining]


def test_plate_mask_update_regenerates_showroom_preserving_approval_and_credits(
    studio_harness,
) -> None:
    """Ajustar tarja regenera original e showroom sem custo e preserva aprovação do showroom."""
    client, db_path, make_jwt = studio_harness
    veh_id = _seed_user_and_vehicle(db_path, "plate-sr", "plate-sr@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('plate-sr')}"}

    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": "Teste Tarja Showroom"},
    ).json()["id"]

    # Foto vertical (retrato 240x400)
    portrait_img = Image.new("RGB", (240, 400), color=(235, 238, 242))
    draw = ImageDraw.Draw(portrait_img)
    draw.rectangle([45, 160, 200, 320], fill=(120, 125, 130))
    buf = io.BytesIO()
    portrait_img.save(buf, format="PNG")
    raw_png = buf.getvalue()

    sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft_id,
            "captureStepCode": "rear_left_34",
            "originalFilename": "portrait.png",
            "mimeType": "image/png",
            "expectedByteSize": len(raw_png),
        },
    ).json()

    upload_res = client.post(
        sess["uploadUrl"],
        headers=headers,
        data={
            "uploadToken": sess["uploadToken"],
            "plateDetected": "true",
            "plateBboxJson": "[0.50, 0.55, 0.78, 0.64]",
            "vehiclesOfferedForSale": "1",
        },
        files={"file": ("portrait.png", raw_png, "image/png")},
    )
    assert upload_res.status_code == 200
    asset = upload_res.json()
    asset_id = asset["id"]
    anon_ver = next(
        v for v in asset["versions"] if v["versionKind"] == "public_original_anonymized"
    )

    # Cria e executa job de showroom virtual
    job = client.post(
        "/api/v1/jobs",
        headers=headers,
        json={
            "draftId": draft_id,
            "mediaAssetId": asset_id,
            "jobType": "showroom_compose",
            "templateId": "tpl-neutral-studio",
            "idempotencyKey": "idem-plate-sr-1",
            "simulateFailure": False,
        },
    )
    assert job.status_code == 201
    run_res = client.post(f"/api/v1/jobs/{job.json()['id']}/run", headers=headers)
    assert run_res.status_code == 200
    assert run_res.json()["status"] == "succeeded"
    sr_ver_id = run_res.json()["resultVersionId"]

    # Aprova ambas as versões
    app_res = client.post(
        "/api/v1/media/approvals",
        headers=headers,
        json={
            "draftId": draft_id,
            "mediaVersionIds": [anon_ver["id"], sr_ver_id],
            "decision": "approved",
        },
    )
    assert app_res.status_code == 200

    acct_before = client.get("/api/v1/credits/account", headers=headers).json()
    anon_bytes_before = client.get(anon_ver["contentUrl"], headers=headers).content
    sr_bytes_before = client.get(
        f"/api/v1/media/versions/{sr_ver_id}/content", headers=headers
    ).content

    # Ajusta tarja para nova posição
    patch_res = client.patch(
        f"/api/v1/autostudio/media/assets/{asset_id}/plate",
        headers=headers,
        json={"plateDetected": True, "plateBbox": [0.20, 0.60, 0.45, 0.70]},
    )
    assert patch_res.status_code == 200
    updated_asset = patch_res.json()
    updated_anon = next(
        v for v in updated_asset["versions"] if v["versionKind"] == "public_original_anonymized"
    )
    updated_sr = next(
        v for v in updated_asset["versions"] if v["versionKind"] == "showroom_virtual"
    )

    assert updated_anon["plateAnonymized"] is True
    assert updated_anon["approvalStatus"] == "pending_approval"
    assert updated_sr["plateAnonymized"] is True
    assert updated_sr["approvalStatus"] == "approved"

    anon_bytes_after = client.get(updated_anon["contentUrl"], headers=headers).content
    sr_bytes_after = client.get(updated_sr["contentUrl"], headers=headers).content
    assert anon_bytes_after != anon_bytes_before
    assert sr_bytes_after != sr_bytes_before

    acct_after = client.get("/api/v1/credits/account", headers=headers).json()
    assert acct_after["availableCredits"] == acct_before["availableCredits"]
    assert acct_after["reservedCredits"] == acct_before["reservedCredits"]

    # Remove tarja (sem placa)
    clear_res = client.patch(
        f"/api/v1/autostudio/media/assets/{asset_id}/plate",
        headers=headers,
        json={"plateDetected": False, "plateBbox": None},
    )
    assert clear_res.status_code == 200
    cleared = clear_res.json()
    cleared_anon = next(
        v for v in cleared["versions"] if v["versionKind"] == "public_original_anonymized"
    )
    cleared_sr = next(
        v for v in cleared["versions"] if v["versionKind"] == "showroom_virtual"
    )
    assert cleared_anon["plateAnonymized"] is False
    assert cleared_sr["plateAnonymized"] is False
    assert cleared_sr["approvalStatus"] == "approved"


def test_auto_approve_on_upload_and_plate_mask_update(studio_harness) -> None:
    """autoApprove=true aprova versão pública no upload/ajuste mantendo original_private privada."""
    client, db_path, make_jwt = studio_harness
    veh_id = _seed_user_and_vehicle(db_path, "auto-app-user", "autoapp@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('auto-app-user')}"}

    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": "Teste Auto Approve"},
    ).json()["id"]

    img = Image.new("RGB", (240, 160), color=(232, 236, 240))
    draw = ImageDraw.Draw(img)
    draw.rectangle([42, 54, 198, 130], fill=(42, 46, 52))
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

    upload_res = client.post(
        sess["uploadUrl"],
        headers=headers,
        data={
            "uploadToken": sess["uploadToken"],
            "plateDetected": "true",
            "plateBboxJson": "[0.38, 0.68, 0.62, 0.78]",
            "vehiclesOfferedForSale": "1",
            "autoApprove": "true",
        },
        files={"file": ("front.png", raw_png, "image/png")},
    )
    assert upload_res.status_code == 200
    asset = upload_res.json()
    asset_id = asset["id"]

    priv_ver = next(v for v in asset["versions"] if v["versionKind"] == "original_private")
    anon_ver = next(
        v for v in asset["versions"] if v["versionKind"] == "public_original_anonymized"
    )
    assert priv_ver["storageScope"] == "private"
    assert anon_ver["storageScope"] == "public_approved"
    assert anon_ver["approvalStatus"] == "approved"

    draft_detail = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers).json()
    assert draft_detail["draft"]["status"] == "ready"

    # Ajuste de tarja com autoApprove=true mantém aprovação e registra auditoria
    patch_res = client.patch(
        f"/api/v1/autostudio/media/assets/{asset_id}/plate",
        headers=headers,
        json={
            "plateDetected": True,
            "plateBbox": [0.35, 0.66, 0.64, 0.79],
            "autoApprove": True,
        },
    )
    assert patch_res.status_code == 200
    patched_anon = next(
        v
        for v in patch_res.json()["versions"]
        if v["versionKind"] == "public_original_anonymized"
    )
    assert patched_anon["storageScope"] == "public_approved"
    assert patched_anon["approvalStatus"] == "approved"

    import sqlite3

    conn = sqlite3.connect(db_path)
    try:
        cnt = conn.execute(
            "SELECT COUNT(*) FROM approvals WHERE draft_id = ? AND decision = 'approved'",
            (draft_id,),
        ).fetchone()[0]
    finally:
        conn.close()
    assert cnt >= 2


def test_damage_markers_notes_no_damages_and_tire_conditions(studio_harness) -> None:
    """Cobre repaired_touchup, nota até 300 chars, marcadores, noDamages e pneus."""
    client, db_path, make_jwt = studio_harness
    veh_id = _seed_user_and_vehicle(db_path, "dmg-user", "dmguser@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('dmg-user')}"}

    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": "Teste Avarias e Pneus"},
    ).json()["id"]

    # Salvar estado dos pneus e declaração de ausência de defeitos
    draft_upd = client.patch(
        f"/api/v1/autostudio/drafts/{draft_id}",
        headers=headers,
        json={
            "noDamagesDeclared": True,
            "frontTiresCondition": "75_pct",
            "rearTiresCondition": "newly_replaced",
        },
    )
    assert draft_upd.status_code == 200
    assert draft_upd.json()["noDamagesDeclared"] is True
    assert draft_upd.json()["frontTiresCondition"] == "75_pct"
    assert draft_upd.json()["rearTiresCondition"] == "newly_replaced"

    # Subir foto de avaria com repaired_touchup e nota > 120 chars (até 300)
    long_note = (
        "Para-choque traseiro com pintura feita recentemente, não houve colisão nem troca de peça; "
        "foi apenas um ralado superficial de estacionamento retocado em oficina especializada."
    )
    assert len(long_note) > 120 and len(long_note) <= 300

    img = Image.new("RGB", (240, 160), color=(220, 224, 230))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_png = buf.getvalue()

    sess = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers,
        json={
            "draftId": draft_id,
            "captureStepCode": "damages",
            "originalFilename": "bumper.png",
            "mimeType": "image/png",
            "expectedByteSize": len(raw_png),
            "damageType": "repaired_touchup",
            "damageNotes": long_note,
        },
    )
    assert sess.status_code == 201
    sess_json = sess.json()

    up = client.post(
        sess_json["uploadUrl"],
        headers=headers,
        data={
            "uploadToken": sess_json["uploadToken"],
            "plateDetected": "false",
            "vehiclesOfferedForSale": "1",
            "autoApprove": "true",
        },
        files={"file": ("bumper.png", raw_png, "image/png")},
    )
    assert up.status_code == 200
    asset = up.json()
    asset_id = asset["id"]
    assert asset["damageType"] == "repaired_touchup"
    assert asset["damageNotes"] == long_note

    # Subir foto de avaria deve desmarcar noDamagesDeclared automaticamente
    detail_after_upload = client.get(
        f"/api/v1/autostudio/drafts/{draft_id}", headers=headers
    ).json()
    assert detail_after_upload["draft"]["noDamagesDeclared"] is False

    # Tentar marcar noDamagesDeclared=true com foto de avaria deve falhar (422)
    blocked = client.patch(
        f"/api/v1/autostudio/drafts/{draft_id}",
        headers=headers,
        json={"noDamagesDeclared": True},
    )
    assert blocked.status_code == 422

    # Editar tipo, nota e adicionar 2 marcadores circulares
    edit_res = client.patch(
        f"/api/v1/autostudio/media/assets/{asset_id}/damage",
        headers=headers,
        json={
            "damageType": "paint",
            "damageNotes": "Dois pontos de retoque no para-choque.",
            "damageMarkers": [
                {"x": 0.3, "y": 0.4, "r": 0.08},
                {"x": 0.72, "y": 0.55, "r": 0.1},
            ],
        },
    )
    assert edit_res.status_code == 200
    edited = edit_res.json()
    assert edited["damageType"] == "paint"
    assert edited["damageNotes"] == "Dois pontos de retoque no para-choque."
    assert len(edited["damageMarkers"]) == 2
    assert edited["damageMarkers"][0]["x"] == 0.3

    # Excluir foto permite marcar noDamagesDeclared=true novamente
    del_res = client.delete(f"/api/v1/autostudio/media/assets/{asset_id}", headers=headers)
    assert del_res.status_code == 200
    ok_again = client.patch(
        f"/api/v1/autostudio/drafts/{draft_id}",
        headers=headers,
        json={"noDamagesDeclared": True},
    )
    assert ok_again.status_code == 200
    assert ok_again.json()["noDamagesDeclared"] is True


def test_provisional_draft_identity_resolver_d12_hmac_mismatch_and_consent(
    studio_harness,
) -> None:
    """Valida Fase 0 (GET puro), veículo provisório oculto (A2), revisão otimista,
    HMAC dual (A6), placa opcional protegida (A5), divergência sem PII (A4),
    múltiplos anúncios simultâneos por VIN (D12), termos (A7) e patrocínio (A11)."""
    import hashlib
    import sqlite3

    client, db_path, make_jwt = studio_harness

    # Dois vendedores independentes sem nenhum veículo cadastrado
    conn = sqlite3.connect(db_path)
    try:
        for uid, email, name in (
            ("seller-alpha", "alpha@example.com", "Alpha Vendedor"),
            ("seller-beta", "beta@example.com", "Beta Vendedor"),
        ):
            conn.execute(
                """
                INSERT OR IGNORE INTO user (
                    id, name, email, email_verified, created_at, updated_at
                ) VALUES (?, ?, ?, 1, '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')
                """,
                (uid, name, email),
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO session (
                    id, token, user_id, expires_at, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, '2099-01-01T00:00:00Z',
                    '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z'
                )
                """,
                (f"sess-{uid}", f"tok-{uid}", uid),
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO profiles (
                    id, user_id, profile_type, display_name, status,
                    created_at, updated_at
                ) VALUES (?, ?, 'private_seller', ?, 'active',
                          '2026-12-12T00:00:00Z', '2026-12-12T00:00:00Z')
                """,
                (f"prof-{uid}", uid, name),
            )
        conn.commit()
    finally:
        conn.close()

    headers_a = {"Authorization": f"Bearer {make_jwt('seller-alpha')}"}
    headers_b = {"Authorization": f"Bearer {make_jwt('seller-beta')}"}

    # 1. Seller A cria rascunho SEM vehicleId (idempotente + veículo provisório oculto)
    create_payload = {
        "title": "Toyota Corolla Altis 2023",
        "askingPriceMinor": 14800000,
        "currencyCode": "BRL",
        "idempotencyKey": "idem-alpha-1",
        "wizardStep": 1,
        "manufactureYear": 2023,
        "modelYear": 2023,
        "originMarketCode": "BR",
        "saleCountryCode": "BR",
        "exteriorColor": "Prata",
        "interiorColor": "Preto",
        "currentOdometerKm": 10000,
        "odometerUnit": "mi",
    }
    d1_res = client.post("/api/v1/autostudio/drafts", headers=headers_a, json=create_payload)
    assert d1_res.status_code == 201, d1_res.text
    d1 = d1_res.json()
    draft_a_id = d1["id"]
    prov_a_id = d1["vehicleId"]
    assert d1["revision"] == 1
    assert d1["wizardStep"] == 1
    assert d1["vehicleSummary"]["status"] == "provisional_draft"
    # 10000 mi -> ~16093 km
    assert d1["vehicleSummary"]["currentOdometerKm"] == 16093

    # Retry idempotente retorna exatamente o mesmo rascunho
    d1_dup = client.post("/api/v1/autostudio/drafts", headers=headers_a, json=create_payload)
    assert d1_dup.status_code == 201
    assert d1_dup.json()["id"] == draft_a_id

    # Fase 0: GET imediato retorna detalhe sem falha
    get_a = client.get(f"/api/v1/autostudio/drafts/{draft_a_id}", headers=headers_a)
    assert get_a.status_code == 200, get_a.text
    assert get_a.json()["draft"]["id"] == draft_a_id

    # Veículo provisório NÃO pode aparecer em /api/v1/vehicles (A2)
    vehs_a = client.get("/api/v1/vehicles", headers=headers_a).json()
    assert all(v["id"] != prov_a_id for v in vehs_a)

    # Revisão otimista: PATCH válido incrementa para 2; expectedRevision=1 retorna 409
    p_ok = client.patch(
        f"/api/v1/autostudio/drafts/{draft_a_id}",
        headers=headers_a,
        json={"expectedRevision": 1, "wizardStep": 2, "title": "Toyota Corolla Altis 2023 Top"},
    )
    assert p_ok.status_code == 200
    assert p_ok.json()["revision"] == 2
    p_conflict = client.patch(
        f"/api/v1/autostudio/drafts/{draft_a_id}",
        headers=headers_a,
        json={"expectedRevision": 1, "title": "Overwrite Stale"},
    )
    assert p_conflict.status_code == 409
    assert p_conflict.json()["detail"]["code"] == "draft_revision_conflict"

    # Upload foto com autoApprove=true (deixa pronto)
    img = Image.new("RGB", (240, 160), color=(232, 236, 240))
    draw = ImageDraw.Draw(img)
    draw.rectangle([42, 54, 198, 130], fill=(42, 46, 52))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_png = buf.getvalue()
    sess_a = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers_a,
        json={
            "draftId": draft_a_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "front_a.png",
            "mimeType": "image/png",
            "expectedByteSize": len(raw_png),
        },
    ).json()
    up_a = client.post(
        sess_a["uploadUrl"],
        headers=headers_a,
        data={"uploadToken": sess_a["uploadToken"], "autoApprove": "true"},
        files={"file": ("front_a.png", raw_png, "image/png")},
    )
    assert up_a.status_code == 200

    # Tentativa de publicar SEM VIN deve falhar (422)
    pub_no_vin = client.post(
        "/api/v1/listings/publish",
        headers=headers_a,
        json={
            "draftId": draft_a_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "pub-alpha-novin",
            "amountMinor": 14800000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Corolla híbrido impecável com revisão.",
            "termsAccepted": True,
        },
    )
    assert pub_no_vin.status_code == 422

    # 2. Etapa 4: Resolve VIN inédito + placa opcional (A5)
    vin_value = "9BRBLWHE0N0123456"
    res_a = client.post(
        f"/api/v1/autostudio/drafts/{draft_a_id}/resolve-identity",
        headers=headers_a,
        json={
            "identifierType": "vin_iso17",
            "identifierValue": vin_value,
            "plateValue": "ABC1D23",
            "plateCountryCode": "BR",
        },
    )
    assert res_a.status_code == 200, res_a.text
    resolved_a = res_a.json()
    assert resolved_a["resolutionStatus"] == "resolved_new"
    canonical_id = resolved_a["canonicalVehicleId"]
    assert canonical_id == prov_a_id
    assert resolved_a["maskedPlate"] == "AB***23"

    # Garante que placa bruta NÃO foi persistida em vehicle_attribute_observations
    conn = sqlite3.connect(db_path)
    try:
        plate_obs = conn.execute(
            """
            SELECT value_text, masked_value, hmac_digest
            FROM vehicle_attribute_observations
            WHERE vehicle_id = ? AND attribute_key = 'plate'
            """,
            (canonical_id,),
        ).fetchone()
        assert plate_obs is not None
        assert plate_obs[0] is None
        assert plate_obs[1] == "AB***23"
        assert plate_obs[2] is not None and len(plate_obs[2]) == 64

        # Simula registro LEGADO (sem hmac_digest) para validar lookup dual (A6)
        legacy_sha = hashlib.sha256(vin_value.encode("utf-8")).hexdigest()
        conn.execute(
            """
            UPDATE vehicle_identifiers
            SET normalized_hash = ?, hmac_digest = NULL
            WHERE vehicle_id = ?
            """,
            (legacy_sha, canonical_id),
        )
        conn.commit()
    finally:
        conn.close()

    # Publicação SEM termsAccepted=True é bloqueada (A7)
    pub_no_terms = client.post(
        "/api/v1/listings/publish",
        headers=headers_a,
        json={
            "draftId": draft_a_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "pub-alpha-noterms",
            "amountMinor": 14800000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Corolla híbrido impecável com revisão.",
            "termsAccepted": False,
        },
    )
    assert pub_no_terms.status_code == 422

    # Publica Seller A com patrocínio (A11) e termos aceitos (A7)
    pub_a = client.post(
        "/api/v1/listings/publish",
        headers=headers_a,
        json={
            "draftId": draft_a_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "pub-alpha-ok",
            "amountMinor": 14800000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Centro",
            "city": "Curitiba",
            "description": "Corolla híbrido impecável com revisão.",
            "termsAccepted": True,
            "termsVersion": "2026-12-v1",
            "reportSponsorshipEnabled": True,
            "reportSponsorshipMaxReports": 25,
        },
    )
    assert pub_a.status_code == 201, pub_a.text
    listing_a = pub_a.json()["summary"]
    assert listing_a["reportSponsorshipEnabled"] is True
    assert listing_a["reportSponsorshipMaxReports"] == 25

    # 3. Seller B anuncia o MESMO VIN com ano divergente (A4 + A6 + D12)
    d2 = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers_b,
        json={
            "title": "Corolla Altis 2022 Beta",
            "manufactureYear": 2022,
            "modelYear": 2023,
            "originMarketCode": "BR",
            "saleCountryCode": "BR",
            "currentOdometerKm": 15000,
        },
    ).json()
    draft_b_id = d2["id"]
    prov_b_id = d2["vehicleId"]

    sess_b = client.post(
        "/api/v1/media/upload-sessions",
        headers=headers_b,
        json={
            "draftId": draft_b_id,
            "captureStepCode": "front_left_34",
            "originalFilename": "front_b.png",
            "mimeType": "image/png",
            "expectedByteSize": len(raw_png),
        },
    ).json()
    client.post(
        sess_b["uploadUrl"],
        headers=headers_b,
        data={"uploadToken": sess_b["uploadToken"], "autoApprove": "true"},
        files={"file": ("front_b.png", raw_png, "image/png")},
    )

    # Primeira chamada detecta divergência SEM expor PII do Seller A
    res_b_mismatch = client.post(
        f"/api/v1/autostudio/drafts/{draft_b_id}/resolve-identity",
        headers=headers_b,
        json={"identifierType": "vin_iso17", "identifierValue": vin_value},
    )
    assert res_b_mismatch.status_code == 200
    mm = res_b_mismatch.json()
    assert mm["resolutionStatus"] == "mismatch_detected"
    assert "manufactureYear" in mm["mismatchedFields"]
    assert "alpha@example.com" not in str(mm)
    assert "Alpha Vendedor" not in str(mm)

    # Confirmar divergência vincula ao mesmo canonical_id + promove hash legado para HMAC (A6)
    res_b_ok = client.post(
        f"/api/v1/autostudio/drafts/{draft_b_id}/resolve-identity",
        headers=headers_b,
        json={
            "identifierType": "vin_iso17",
            "identifierValue": vin_value,
            "confirmMismatch": True,
        },
    )
    assert res_b_ok.status_code == 200, res_b_ok.text
    rb = res_b_ok.json()
    assert rb["resolutionStatus"] == "mismatch_flagged"
    assert rb["canonicalVehicleId"] == canonical_id
    assert rb["upgradedLegacyHash"] is True

    # Seller B publica SIMULTANEAMENTE sem bloqueio de duplicidade (D12)!
    pub_b = client.post(
        "/api/v1/listings/publish",
        headers=headers_b,
        json={
            "draftId": draft_b_id,
            "packageCode": "sandbox_private_30d",
            "idempotencyKey": "pub-beta-ok",
            "amountMinor": 14950000,
            "currencyCode": "BRL",
            "countryCode": "BR",
            "regionLabel": "Batel",
            "city": "Curitiba",
            "description": "Mesmo veículo anunciado em paralelo por outro vendedor.",
            "termsAccepted": True,
        },
    )
    assert pub_b.status_code == 201, pub_b.text
    assert pub_b.json()["summary"]["vehicleId"] == canonical_id

    conn = sqlite3.connect(db_path)
    try:
        active_cnt = conn.execute(
            "SELECT COUNT(*) FROM listings WHERE vehicle_id = ? AND status = 'published'",
            (canonical_id,),
        ).fetchone()[0]
        assert active_cnt == 2

        own_cnt = conn.execute(
            "SELECT COUNT(*) FROM ownership_links WHERE vehicle_id = ?",
            (canonical_id,),
        ).fetchone()[0]
        assert own_cnt == 0  # Anunciar NÃO cria proprietário comprovado

        consent_cnt = conn.execute(
            "SELECT COUNT(*) FROM consent_records WHERE vehicle_id = ?",
            (canonical_id,),
        ).fetchone()[0]
        assert consent_cnt == 2

        audit_row = conn.execute(
            """
            SELECT review_status, resolution_action
            FROM vehicle_identity_audit
            WHERE provisional_vehicle_id = ? AND canonical_vehicle_id = ?
            """,
            (prov_b_id, canonical_id),
        ).fetchone()
        assert audit_row == ("pending_review", "linked_existing_mismatch")

        upgraded_hmac = conn.execute(
            "SELECT hmac_digest FROM vehicle_identifiers WHERE vehicle_id = ?",
            (canonical_id,),
        ).fetchone()[0]
        assert upgraded_hmac is not None and len(upgraded_hmac) == 64

        prov_b_status = conn.execute(
            "SELECT status, merged_into_vehicle_id FROM vehicles WHERE id = ?",
            (prov_b_id,),
        ).fetchone()
        assert prov_b_status == ("merged_placeholder", canonical_id)
        # Odômetro 15000 < 16093 deve ter sido sinalizado de forma não-acusatória
        rollback_cnt = conn.execute(
            """
            SELECT COUNT(*) FROM odometer_records
            WHERE vehicle_id = ? AND rollback_review_flagged = 1
            """,
            (canonical_id,),
        ).fetchone()[0]
        assert rollback_cnt == 1
    finally:
        conn.close()


def test_draft_detail_orders_assets_by_capture_step_sort_order(studio_harness) -> None:
    """Mesmo enviando traseira antes da frontal diagonal esquerda, GET retorna em sort_order."""
    client, db_path, make_jwt = studio_harness
    veh_id = _seed_user_and_vehicle(db_path, "order-user", "order-user@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('order-user')}"}

    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": "Teste Ordem Fotos"},
    ).json()["id"]

    img = Image.new("RGB", (240, 160), color=(220, 226, 232))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_png = buf.getvalue()

    def _upload(step_code: str, filename: str) -> None:
        sess = client.post(
            "/api/v1/media/upload-sessions",
            headers=headers,
            json={
                "draftId": draft_id,
                "captureStepCode": step_code,
                "originalFilename": filename,
                "mimeType": "image/png",
                "expectedByteSize": len(raw_png),
            },
        )
        assert sess.status_code == 201
        sj = sess.json()
        up = client.post(
            sj["uploadUrl"],
            headers=headers,
            data={"uploadToken": sj["uploadToken"], "plateDetected": "false"},
            files={"file": (filename, raw_png, "image/png")},
        )
        assert up.status_code == 200

    # Envia fora de ordem: damages (16), rear (6), front_left_34 (1)
    _upload("damages", "dmg.png")
    _upload("rear", "rear.png")
    _upload("front_left_34", "front_left_34.png")

    detail = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers)
    assert detail.status_code == 200
    codes = [a["captureStepCode"] for a in detail.json()["assets"]]
    assert codes == ["front_left_34", "rear", "damages"]


def test_damage_repair_single_vs_before_after_rules(studio_harness) -> None:
    """Não reparado aceita somente 1 foto ('single'); reparado aceita par antes/depois."""
    client, db_path, make_jwt = studio_harness
    veh_id = _seed_user_and_vehicle(db_path, "dmg-repair", "dmg-repair@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('dmg-repair')}"}

    draft_id = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"vehicleId": veh_id, "title": "Teste Avaria Reparada"},
    ).json()["id"]

    img = Image.new("RGB", (240, 160), color=(210, 215, 220))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_png = buf.getvalue()

    def _upload_damage(
        *,
        group_id: str,
        repaired: bool,
        stage: str | None = None,
        replace: bool = False,
    ):
        body = {
            "draftId": draft_id,
            "captureStepCode": "damages",
            "originalFilename": "dmg.png",
            "mimeType": "image/png",
            "expectedByteSize": len(raw_png),
            "damageType": "scratch",
            "damageNotes": "Risco no para-lama",
            "damageRepaired": repaired,
            "damageGroupId": group_id,
            "replaceExisting": replace,
        }
        if stage is not None:
            body["damagePhotoStage"] = stage
        return client.post("/api/v1/media/upload-sessions", headers=headers, json=body)

    # 1. Não reparado com stage='before' deve ser bloqueado (422)
    bad_stage = _upload_damage(group_id="grp-unrepaired", repaired=False, stage="before")
    assert bad_stage.status_code == 422

    # 2. Não reparado -> 1 foto única permitida
    s_unrep = _upload_damage(group_id="grp-unrepaired", repaired=False)
    assert s_unrep.status_code == 201
    sj = s_unrep.json()
    u_unrep = client.post(
        sj["uploadUrl"],
        headers=headers,
        data={"uploadToken": sj["uploadToken"], "plateDetected": "false"},
        files={"file": ("unrep.png", raw_png, "image/png")},
    )
    assert u_unrep.status_code == 200
    assert u_unrep.json()["damageRepaired"] is False
    assert u_unrep.json()["damagePhotoStage"] == "single"

    # 3. 2ª foto no mesmo grupo não reparado deve ser bloqueada (422)
    dup_unrep = _upload_damage(group_id="grp-unrepaired", repaired=False)
    assert dup_unrep.status_code == 422

    # 4. Reparado -> permite Antes e Depois no mesmo damageGroupId
    s_before = _upload_damage(group_id="grp-repaired", repaired=True, stage="before")
    assert s_before.status_code == 201
    sbj = s_before.json()
    u_before = client.post(
        sbj["uploadUrl"],
        headers=headers,
        data={"uploadToken": sbj["uploadToken"], "plateDetected": "false"},
        files={"file": ("before.png", raw_png, "image/png")},
    )
    assert u_before.status_code == 200
    assert u_before.json()["damageRepaired"] is True
    assert u_before.json()["damagePhotoStage"] == "before"

    s_after = _upload_damage(group_id="grp-repaired", repaired=True, stage="after")
    assert s_after.status_code == 201
    saj = s_after.json()
    u_after = client.post(
        saj["uploadUrl"],
        headers=headers,
        data={"uploadToken": saj["uploadToken"], "plateDetected": "false"},
        files={"file": ("after.png", raw_png, "image/png")},
    )
    assert u_after.status_code == 200
    assert u_after.json()["damageRepaired"] is True
    assert u_after.json()["damagePhotoStage"] == "after"
    assert u_after.json()["damageGroupId"] == "grp-repaired"


def test_draft_maintenance_documents_persisted_in_db_and_repointed_on_vin(
    studio_harness,
) -> None:
    """Anexos (PDF/foto) ficam em vehicle_documents + media_blobs e acompanham o VIN."""
    client, db_path, make_jwt = studio_harness
    _seed_user_and_vehicle(db_path, "doc-owner", "doc-owner@example.com")
    headers = {"Authorization": f"Bearer {make_jwt('doc-owner')}"}

    created = client.post(
        "/api/v1/autostudio/drafts",
        headers=headers,
        json={"title": "Rascunho Com Comprovantes", "manufactureYear": 2023, "modelYear": 2023},
    )
    assert created.status_code == 201
    draft_id = created.json()["id"]
    prov_vehicle_id = created.json()["vehicleId"]

    pdf_bytes = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
    img = Image.new("RGB", (240, 160), color=(215, 220, 225))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    png_bytes = buf.getvalue()

    # 1. Rejeita arquivo inválido (.exe)
    bad = client.post(
        f"/api/v1/autostudio/drafts/{draft_id}/documents",
        headers=headers,
        data={"documentCategory": "maintenance_receipt"},
        files={"file": ("virus.exe", b"MZ\x90\x00invalid", "application/octet-stream")},
    )
    assert bad.status_code == 422

    # 2. Envia PDF válido e foto PNG válida
    up_pdf = client.post(
        f"/api/v1/autostudio/drafts/{draft_id}/documents",
        headers=headers,
        data={"documentCategory": "owner_manual", "notes": "Manual completo"},
        files={"file": ("manual-2023.pdf", pdf_bytes, "application/pdf")},
    )
    assert up_pdf.status_code == 201, up_pdf.text
    pdf_doc = up_pdf.json()
    assert pdf_doc["storageBackend"] == "turso_media_blobs"
    assert pdf_doc["mimeType"] == "application/pdf"
    assert pdf_doc["documentCategory"] == "owner_manual"

    up_png = client.post(
        f"/api/v1/autostudio/drafts/{draft_id}/documents",
        headers=headers,
        data={"documentCategory": "maintenance_receipt"},
        files={"file": ("revisao-40k.png", png_bytes, "image/png")},
    )
    assert up_png.status_code == 201, up_png.text
    png_doc = up_png.json()

    # 3. Confirma gravação nas duas tabelas do banco (vehicle_documents + media_blobs)
    conn = sqlite3.connect(db_path)
    try:
        doc_rows = conn.execute(
            "SELECT storage_key, vehicle_id FROM vehicle_documents WHERE draft_id = ?",
            (draft_id,),
        ).fetchall()
        assert len(doc_rows) == 2
        for key, vid in doc_rows:
            assert vid == prov_vehicle_id
            blob = conn.execute(
                "SELECT byte_size FROM media_blobs WHERE storage_key = ?", (key,)
            ).fetchone()
            assert blob is not None and blob[0] > 0
    finally:
        conn.close()

    # 4. Download com headers seguros
    dl = client.get(pdf_doc["contentUrl"], headers=headers)
    assert dl.status_code == 200
    assert dl.content == pdf_bytes
    assert dl.headers.get("x-content-type-options") == "nosniff"

    # 5. Exclui o PNG e confirma remoção em vehicle_documents + media_blobs
    del_res = client.delete(f"/api/v1/autostudio/documents/{png_doc['id']}", headers=headers)
    assert del_res.status_code == 200

    detail = client.get(f"/api/v1/autostudio/drafts/{draft_id}", headers=headers)
    assert detail.status_code == 200
    assert len(detail.json()["documents"]) == 1
    assert detail.json()["documents"][0]["id"] == pdf_doc["id"]

    # 6. Resolve VIN vinculando a outro veículo existente -> reaponta vehicle_documents
    canon_id = _seed_user_and_vehicle(db_path, "doc-canon", "doc-canon@example.com")
    conn = sqlite3.connect(db_path)
    try:
        vin = "9BRBLWHE0N0999111"
        norm_hash = hashlib.sha256(vin.encode("utf-8")).hexdigest()
        conn.execute(
            """
            INSERT INTO vehicle_identifiers (
                id, vehicle_id, identifier_type, normalized_hash, masked_value,
                is_iso_standard, validation_status, market_code, created_at
            ) VALUES ('id-doc-canon', ?, 'vin_iso17', ?, '9BRBLW******9111',
                      1, 'valid', 'BR', '2026-01-01T00:00:00Z')
            """,
            (canon_id, norm_hash),
        )
        conn.commit()
    finally:
        conn.close()

    res_id = client.post(
        f"/api/v1/autostudio/drafts/{draft_id}/resolve-identity",
        headers=headers,
        json={
            "identifierType": "vin_iso17",
            "identifierValue": "9BRBLWHE0N0999111",
            "confirmMismatch": True,
        },
    )
    assert res_id.status_code == 200, res_id.text

    conn = sqlite3.connect(db_path)
    try:
        new_vid = conn.execute(
            "SELECT vehicle_id FROM vehicle_documents WHERE id = ?", (pdf_doc["id"],)
        ).fetchone()[0]
        assert new_vid == canon_id
    finally:
        conn.close()




