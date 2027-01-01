"""Conexão libSQL/Turso para FastAPI sem gerenciamento concorrente de migrations.

Drizzle Kit (TypeScript) é a fonte única de DDL. Este módulo apenas abre conexões
parametrizadas, aplica PRAGMAs de integridade e controla commit/rollback explícitos.
"""

import time
from collections.abc import Callable, Generator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import libsql

from app.core.config import MONOREPO_ROOT, Settings, get_settings

_WAL_INITIALIZED_PATHS: set[str] = set()


def resolve_libsql_target(raw_url: str) -> tuple[str, bool]:
    """Resolve URL `file:` para caminho absoluto local ou retorna URL remota Turso."""
    cleaned = raw_url.strip()
    if not cleaned.startswith("file:"):
        return cleaned, False

    file_part = cleaned.removeprefix("file:")
    path = Path(file_part)
    if not path.is_absolute():
        path = (MONOREPO_ROOT / path).resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    return str(path), True


def open_libsql_connection(settings: Settings) -> Any:
    """Abre conexão libSQL habilitando foreign keys, WAL local e busy timeout."""
    target, is_local = resolve_libsql_target(settings.turso_database_url)
    if is_local:
        conn = libsql.connect(target)
        if target not in _WAL_INITIALIZED_PATHS:
            try:
                conn.execute("PRAGMA journal_mode = WAL")
                _WAL_INITIALIZED_PATHS.add(target)
            except Exception:
                # Outro worker/thread pode estar inicializando WAL simultaneamente
                pass
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA busy_timeout = 5000")
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    auth_token = settings.turso_auth_token.strip() or None
    conn = libsql.connect(target, auth_token=auth_token)
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        return conn
    except Exception as exc:
        try:
            conn.close()
        except Exception:
            pass
        if "stream not found" in str(exc).lower() and target.startswith("libsql://"):
            https_target = target.replace("libsql://", "https://", 1)
            conn = libsql.connect(https_target, auth_token=auth_token)
            conn.execute("PRAGMA foreign_keys = ON")
            return conn
        raise


def run_with_lock_retry[T](operation: Callable[[], T], max_attempts: int = 8) -> T:
    """Executa operação de escrita com retry curto caso SQLite local reporte lock transitório."""
    for attempt in range(max_attempts):
        try:
            return operation()
        except Exception as exc:
            if "database is locked" not in str(exc).lower() or attempt == max_attempts - 1:
                raise
            time.sleep(0.02 * (attempt + 1))
    raise RuntimeError("Unreachable retry loop")


@contextmanager
def get_db_connection(settings: Settings | None = None) -> Generator[Any, None, None]:
    """Gerenciador de conexão com fechamento garantido."""
    active_settings = settings or get_settings()
    conn = open_libsql_connection(active_settings)
    try:
        yield conn
    finally:
        conn.close()
