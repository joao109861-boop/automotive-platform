"""Prova técnica Python: DDL Drizzle -> escrita/leitura libSQL, FK, rollback e concorrência."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import libsql
import pytest
from fastapi.testclient import TestClient

from app.core.config import MONOREPO_ROOT, Settings, get_settings
from app.main import create_app

DRIZZLE_MIGRATION_DIR = MONOREPO_ROOT / "packages" / "database" / "migrations"


def apply_drizzle_migrations_to_file(db_path: Path) -> None:
    sql_files = sorted(DRIZZLE_MIGRATION_DIR.glob("*.sql"))
    assert sql_files, "Nenhuma migration Drizzle encontrada em packages/database/migrations"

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


@pytest.fixture()
def migrated_client(tmp_path: Path) -> TestClient:
    db_path = tmp_path / "probe.db"
    apply_drizzle_migrations_to_file(db_path)

    test_settings = Settings(TURSO_DATABASE_URL=f"file:{db_path.as_posix()}")
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: test_settings
    with TestClient(app) as client:
        yield client


def test_db_health_confirms_drizzle_tables_and_foreign_keys(migrated_client: TestClient) -> None:
    res = migrated_client.get("/api/v1/health/db")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["foreignKeysEnabled"] is True
    assert body["drizzleTablesReady"] is True
    assert body["probeTablesFound"] == ["foundation_probe_batches", "foundation_probe_records"]


def test_monetary_precision_currencies_and_fk_enforcement(migrated_client: TestClient) -> None:
    batch_res = migrated_client.post(
        "/api/v1/foundation/batches",
        json={"label": "Pytest BR/PY Monetary Proof", "countryCode": "PY"},
    )
    assert batch_res.status_code == 201
    batch = batch_res.json()
    assert batch["createdAt"].endswith("Z")

    pyg_record = migrated_client.post(
        "/api/v1/foundation/records",
        json={
            "batchId": batch["id"],
            "amountMinor": 185000000,
            "currencyCode": "PYG",
            "fxRateMicros": 7850000000,
            "fxQuotedAt": "2026-12-11T23:55:00Z",
            "sourceWriter": "pytest-fastapi",
        },
    )
    assert pyg_record.status_code == 201
    assert pyg_record.json()["amountMinor"] == 185000000
    assert pyg_record.json()["currencyCode"] == "PYG"

    orphan_record = migrated_client.post(
        "/api/v1/foundation/records",
        json={
            "batchId": "99999999-9999-4999-8999-999999999999",
            "amountMinor": 5000,
            "currencyCode": "USD",
            "sourceWriter": "pytest-fastapi",
        },
    )
    assert orphan_record.status_code == 422
    assert orphan_record.json()["detail"]["code"] == "foreign_key_violation"

    read_res = migrated_client.get(f"/api/v1/foundation/batches/{batch['id']}")
    assert read_res.status_code == 200
    assert len(read_res.json()["records"]) == 1


def test_transactional_rollback_probe(migrated_client: TestClient) -> None:
    res = migrated_client.post("/api/v1/foundation/rollback-probe")
    assert res.status_code == 200
    data = res.json()
    assert data["rolledBack"] is True
    assert data["persistedRowsAfterRollback"] == 0


def test_concurrent_writes_on_local_libsql(migrated_client: TestClient) -> None:
    batch = migrated_client.post(
        "/api/v1/foundation/batches",
        json={"label": "Concurrency Batch", "countryCode": "BR"},
    ).json()

    def write_one(index: int) -> int:
        resp = migrated_client.post(
            "/api/v1/foundation/records",
            json={
                "batchId": batch["id"],
                "amountMinor": 100000 + index,
                "currencyCode": "BRL",
                "sourceWriter": f"worker-{index}",
            },
        )
        return resp.status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = list(pool.map(write_one, range(8)))

    assert all(code == 201 for code in statuses)
    fetched = migrated_client.get(f"/api/v1/foundation/batches/{batch['id']}").json()
    assert len(fetched["records"]) == 8
