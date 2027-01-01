"""Prova técnica remota (Turso Cloud dev): FK, DDL Drizzle, escrita/leitura e limpeza."""

import sys
from pathlib import Path

MONOREPO_ROOT = Path(__file__).resolve().parents[1]
API_DIR = MONOREPO_ROOT / "apps" / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_db_connection  # noqa: E402
from app.repositories.foundation_probe_repository import (  # noqa: E402
    ForeignKeyViolationError,
    FoundationProbeRepository,
)
from app.schemas.foundation import FoundationBatchCreate, FoundationRecordCreate  # noqa: E402

REQUIRED_TABLES = (
    "foundation_probe_batches",
    "foundation_probe_records",
    "jwks",
    "organizations",
    "profiles",
    "vehicle_configurations",
    "vehicles",
    "consent_records",
    "vehicle_identity_audit",
    "listing_snapshots",
    "vehicle_commercial_passages",
    "vehicle_photo_history",
    "vehicle_damage_records",
    "vehicle_documents",
    "vehicle_reports",
    "report_entitlements",
    "acquisition_evaluations",
)


def main() -> None:
    settings = get_settings()
    if settings.database_mode != "remote-turso":
        print(
            "[verify-turso] Erro: TURSO_DATABASE_URL precisa apontar para Turso remoto "
            "(libsql:// ou https://), e não file: local."
        )
        raise SystemExit(1)

    if not settings.turso_auth_token.strip():
        print("[verify-turso] Erro: TURSO_AUTH_TOKEN está vazio no ambiente / .env.")
        raise SystemExit(1)

    with get_db_connection(settings) as conn:
        repo = FoundationProbeRepository(conn)
        fk_enabled, _ = repo.check_health()
        if not fk_enabled:
            print("[verify-turso] Erro: PRAGMA foreign_keys não retornou 1.")
            raise SystemExit(1)

        placeholders = ", ".join("?" for _ in REQUIRED_TABLES)
        rows = conn.execute(
            f"SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ({placeholders})",
            REQUIRED_TABLES,
        ).fetchall()
        found = {str(row[0]) for row in rows}
        missing = sorted(set(REQUIRED_TABLES) - found)
        if missing:
            print(
                "[verify-turso] Erro: tabelas ausentes no banco remoto. "
                f"Execute `pnpm db:migrate` antes. Ausentes: {', '.join(missing)}"
            )
            raise SystemExit(1)

        batch = repo.create_batch(
            FoundationBatchCreate(
                label="Turso Remote Dev Smoke Probe",
                countryCode="BR",
            )
        )
        try:
            record = repo.create_record(
                FoundationRecordCreate(
                    batchId=batch.id,
                    amountMinor=123456,
                    currencyCode="BRL",
                    fxRateMicros=5000000,
                    fxQuotedAt="2026-12-12T00:00:00Z",
                    sourceWriter="verify-turso-remote",
                )
            )
            loaded = repo.get_batch_with_records(batch.id)
            if loaded is None or len(loaded.records) != 1 or loaded.records[0].id != record.id:
                print("[verify-turso] Erro: leitura após escrita no Turso remoto falhou.")
                raise SystemExit(1)

            try:
                repo.create_record(
                    FoundationRecordCreate(
                        batchId="99999999-9999-4999-8999-999999999999",
                        amountMinor=100,
                        currencyCode="USD",
                        sourceWriter="verify-turso-remote",
                    )
                )
            except ForeignKeyViolationError:
                pass
            else:
                print("[verify-turso] Erro: FK inválida não foi bloqueada no Turso remoto.")
                raise SystemExit(1)

            rollback_res = repo.execute_rollback_probe()
            if not rollback_res.rolled_back or rollback_res.persisted_rows_after_rollback != 0:
                print("[verify-turso] Erro: rollback transacional remoto falhou.")
                raise SystemExit(1)
        finally:
            conn.execute("DELETE FROM foundation_probe_records WHERE batch_id = ?", (batch.id,))
            conn.execute("DELETE FROM foundation_probe_batches WHERE id = ?", (batch.id,))
            conn.commit()

    print(
        "[verify-turso] OK: Turso remoto validado (tabelas Drizzle 0000–0026, FK=ON, "
        "escrita/leitura FastAPI, bloqueio FK, rollback e limpeza concluídos)."
    )


if __name__ == "__main__":
    main()
