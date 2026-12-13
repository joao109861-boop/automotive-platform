"""Worker persistente para execução agendada do Radar Diário IA (DAILY_AI_OPPORTUNITY_SCAN)."""

from __future__ import annotations

import argparse
import json
import time

from app.core.config import get_settings
from app.core.database import get_db_connection
from app.modules.intelligence_radar.repository import IntelligenceRadarRepository


def run_once() -> dict[str, int]:
    """Executa uma passagem idempotente sobre jobs ativos do Radar Diário."""
    settings = get_settings()
    with get_db_connection(settings) as conn:
        repo = IntelligenceRadarRepository(conn)
        return repo.run_pending_scheduled_radar_jobs()


def main() -> None:
    parser = argparse.ArgumentParser(description="Opportunity Radar persistent worker")
    parser.add_argument("--once", action="store_true", help="Run a single pass and exit")
    parser.add_argument("--loop", action="store_true", help="Run continuously in a loop")
    parser.add_argument(
        "--interval-seconds",
        type=int,
        default=60,
        help="Polling interval in seconds when running in --loop mode",
    )
    args = parser.parse_args()

    if args.loop and not args.once:
        while True:
            summary = run_once()
            print(json.dumps(summary), flush=True)
            time.sleep(max(5, args.interval_seconds))
    else:
        summary = run_once()
        print(json.dumps(summary), flush=True)


if __name__ == "__main__":
    main()
