"""Popula o catálogo técnico Vehicle Master com a fixture autorizada de forma idempotente."""

import sys
from pathlib import Path

MONOREPO_ROOT = Path(__file__).resolve().parents[1]
API_DIR = MONOREPO_ROOT / "apps" / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_db_connection  # noqa: E402
from app.modules.vehicle_master.repository import VehicleMasterRepository  # noqa: E402


def main() -> None:
    settings = get_settings()
    with get_db_connection(settings) as conn:
        result = VehicleMasterRepository(conn).import_authorized_fixture()
    print(
        f"[seed] Vehicle Master fixture '{result.source_key}' imported: "
        f"{result.configurations_imported} configs, {result.specifications_imported} specs."
    )


if __name__ == "__main__":
    main()
