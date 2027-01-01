"""Script CLI idempotente de backfill histórico do AutoPassport (Fase 3).

Uso:
    uv run --directory apps/api python ../../scripts/backfill_autopassport_history.py

Nunca inventa donos, manutenções ou datas inexistentes; materializa apenas
snapshots `legacy_backfill`, passagens comerciais, fotos públicas anonimizadas
e registros de avarias já existentes em `listings`.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

MONOREPO_ROOT = Path(__file__).resolve().parents[1]
API_DIR = MONOREPO_ROOT / "apps" / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_db_connection  # noqa: E402
from app.modules.autopassport.capture import AutoPassportCaptureService  # noqa: E402


def main() -> None:
    settings = get_settings()
    with get_db_connection(settings) as conn:
        totals = AutoPassportCaptureService(conn).backfill_legacy_listings()
    print(
        json.dumps(
            {
                "databaseMode": settings.database_mode,
                "backfillResult": totals,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
