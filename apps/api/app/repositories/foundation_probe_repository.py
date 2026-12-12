"""Repositório parametrizado para tabelas de prova técnica migradas via Drizzle."""

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.schemas.foundation import (
    FoundationBatchCreate,
    FoundationBatchRead,
    FoundationBatchWithRecords,
    FoundationRecordCreate,
    FoundationRecordRead,
    RollbackProbeResult,
)


class ForeignKeyViolationError(Exception):
    """Lançada quando uma chave estrangeira não existe no banco."""


class FoundationProbeRepository:
    """Executa operações SQL estritamente parametrizadas no libSQL/Turso."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def check_health(self) -> tuple[bool, list[str]]:
        fk_row = self.conn.execute("PRAGMA foreign_keys").fetchone()
        fk_enabled = bool(fk_row and fk_row[0] == 1)
        rows = self.conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (?, ?) ORDER BY name",
            ("foundation_probe_batches", "foundation_probe_records"),
        ).fetchall()
        found_tables = [str(row[0]) for row in rows]
        return fk_enabled, found_tables

    def create_batch(self, payload: FoundationBatchCreate) -> FoundationBatchRead:
        batch_id = str(uuid4())
        created_at = datetime.now(UTC).isoformat().replace("+00:00", "Z")

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO foundation_probe_batches (id, label, country_code, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (batch_id, payload.label, payload.country_code, created_at),
            )
            self.conn.commit()

        run_with_lock_retry(_insert)
        return FoundationBatchRead(
            id=batch_id,
            label=payload.label,
            country_code=payload.country_code,
            created_at=created_at,
        )

    def create_record(self, payload: FoundationRecordCreate) -> FoundationRecordRead:
        record_id = str(uuid4())
        recorded_at = datetime.now(UTC).isoformat().replace("+00:00", "Z")

        def _insert() -> None:
            try:
                self.conn.execute(
                    """
                    INSERT INTO foundation_probe_records (
                        id, batch_id, amount_minor, currency_code,
                        fx_rate_micros, fx_quoted_at, recorded_at, source_writer
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        record_id,
                        payload.batch_id,
                        payload.amount_minor,
                        payload.currency_code,
                        payload.fx_rate_micros,
                        payload.fx_quoted_at,
                        recorded_at,
                        payload.source_writer,
                    ),
                )
                self.conn.commit()
            except Exception as exc:
                self.conn.rollback()
                message = str(exc).lower()
                if "foreign key" in message or "constraint" in message:
                    raise ForeignKeyViolationError("Referenced batch_id does not exist") from exc
                raise

        run_with_lock_retry(_insert)

        return FoundationRecordRead(
            id=record_id,
            batch_id=payload.batch_id,
            amount_minor=payload.amount_minor,
            currency_code=payload.currency_code,
            fx_rate_micros=payload.fx_rate_micros,
            fx_quoted_at=payload.fx_quoted_at,
            recorded_at=recorded_at,
            source_writer=payload.source_writer,
        )

    def get_batch_with_records(self, batch_id: str) -> FoundationBatchWithRecords | None:
        batch_row = self.conn.execute(
            """
            SELECT id, label, country_code, created_at
            FROM foundation_probe_batches
            WHERE id = ?
            """,
            (batch_id,),
        ).fetchone()
        if batch_row is None:
            return None

        record_rows = self.conn.execute(
            """
            SELECT id, batch_id, amount_minor, currency_code,
                   fx_rate_micros, fx_quoted_at, recorded_at, source_writer
            FROM foundation_probe_records
            WHERE batch_id = ?
            ORDER BY recorded_at ASC
            """,
            (batch_id,),
        ).fetchall()

        batch = FoundationBatchRead(
            id=str(batch_row[0]),
            label=str(batch_row[1]),
            country_code=batch_row[2],
            created_at=str(batch_row[3]),
        )
        records = [
            FoundationRecordRead(
                id=str(row[0]),
                batch_id=str(row[1]),
                amount_minor=int(row[2]),
                currency_code=row[3],
                fx_rate_micros=int(row[4]) if row[4] is not None else None,
                fx_quoted_at=str(row[5]) if row[5] is not None else None,
                recorded_at=str(row[6]),
                source_writer=str(row[7]),
            )
            for row in record_rows
        ]
        return FoundationBatchWithRecords(batch=batch, records=records)

    def execute_rollback_probe(self) -> RollbackProbeResult:
        probe_batch_id = str(uuid4())
        now_utc = datetime.now(UTC).isoformat().replace("+00:00", "Z")

        self.conn.execute(
            """
            INSERT INTO foundation_probe_batches (id, label, country_code, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (probe_batch_id, "rollback-probe-temp", "BR", now_utc),
        )
        self.conn.rollback()

        count_row = self.conn.execute(
            "SELECT COUNT(*) FROM foundation_probe_batches WHERE id = ?",
            (probe_batch_id,),
        ).fetchone()
        persisted = int(count_row[0]) if count_row else 0
        return RollbackProbeResult(
            rolled_back=(persisted == 0),
            persisted_rows_after_rollback=persisted,
        )
