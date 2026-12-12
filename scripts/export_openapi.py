"""Exporta o schema OpenAPI canônico do FastAPI para packages/api-client/openapi.json."""

import json
import sys
from pathlib import Path

MONOREPO_ROOT = Path(__file__).resolve().parents[1]
API_DIR = MONOREPO_ROOT / "apps" / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.main import app  # noqa: E402

OUTPUT_FILE = MONOREPO_ROOT / "packages" / "api-client" / "openapi.json"


def main() -> None:
    schema = app.openapi()
    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(schema, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[openapi] Exported canonical schema to {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
