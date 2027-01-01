"""Abstração de armazenamento de mídia (local_fs / Turso media_blobs / pronto para R2)."""

from __future__ import annotations

import base64
import os
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.core.config import MONOREPO_ROOT, is_vercel_runtime
from app.core.database import run_with_lock_retry


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class MediaStorage:
    """Persiste binários privados e públicos aprovados sem misturar escopos.

    Em ambiente local/CI utiliza `.local/media/<scope>/...`. Em serverless Vercel sem R2
    configurado, utiliza a tabela `media_blobs` para evitar perda entre cold starts.
    """

    def __init__(self, conn: Any) -> None:
        self.conn = conn
        self.base_dir = MONOREPO_ROOT / ".local" / "media"

    @property
    def backend_name(self) -> str:
        if os.environ.get("R2_BUCKET", "").strip():
            # Bucket R2 configurado externamente no futuro; mantém fallback local/db nesta etapa
            return "r2_pending_local_fallback"
        return "turso_media_blobs" if is_vercel_runtime() else "local_fs"

    def _safe_local_path(self, storage_key: str) -> Path:
        cleaned = storage_key.lstrip("/").replace("\\", "/")
        if ".." in Path(cleaned).parts:
            raise ValueError("Invalid storage key traversal.")
        return (self.base_dir / cleaned).resolve()

    def put_bytes(
        self,
        *,
        storage_key: str,
        storage_scope: str,
        mime_type: str,
        content: bytes,
        persist_to_db: bool = False,
    ) -> str:
        backend = "turso_media_blobs" if persist_to_db else self.backend_name
        if backend == "turso_media_blobs":
            encoded = base64.b64encode(content).decode("ascii")
            now = _utc_now()

            def _upsert() -> None:
                self.conn.execute(
                    """
                    INSERT OR REPLACE INTO media_blobs (
                        storage_key, storage_scope, mime_type, byte_size, content_b64, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (storage_key, storage_scope, mime_type, len(content), encoded, now),
                )
                self.conn.commit()

            run_with_lock_retry(_upsert)
            return backend

        target = self._safe_local_path(storage_key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        return backend

    def get_bytes(self, storage_key: str) -> bytes | None:
        row = self.conn.execute(
            "SELECT content_b64 FROM media_blobs WHERE storage_key = ?",
            (storage_key,),
        ).fetchone()
        if row is not None and row[0]:
            return base64.b64decode(str(row[0]))

        target = self._safe_local_path(storage_key)
        if target.exists() and target.is_file():
            return target.read_bytes()
        return None
