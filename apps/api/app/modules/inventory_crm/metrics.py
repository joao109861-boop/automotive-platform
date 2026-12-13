"""Cálculos determinísticos em UTC para permanência (24h), aging, médias e medianas."""

from __future__ import annotations

from datetime import UTC, datetime
from statistics import median


def parse_utc_iso(ts: str) -> datetime:
    cleaned = ts.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def normalize_utc_iso(ts: str) -> str:
    return parse_utc_iso(ts).isoformat().replace("+00:00", "Z")


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def elapsed_hours_and_days(start_iso: str, end_iso: str) -> tuple[float, float]:
    start_dt = parse_utc_iso(start_iso)
    end_dt = parse_utc_iso(end_iso)
    seconds = max(0.0, (end_dt - start_dt).total_seconds())
    hours = round(seconds / 3600.0, 2)
    days = round(hours / 24.0, 2)
    return hours, days


def classify_aging_bucket(
    days: float, bucket1: int = 30, bucket2: int = 60, bucket3: int = 90
) -> str:
    if days <= bucket1:
        return f"0-{bucket1}"
    if days <= bucket2:
        return f"{bucket1 + 1}-{bucket2}"
    if days <= bucket3:
        return f"{bucket2 + 1}-{bucket3}"
    return f"{bucket3}+"


def compute_mean_and_median(values: list[float]) -> tuple[float | None, float | None]:
    if not values:
        return None, None
    mean_val = round(sum(values) / len(values), 2)
    median_val = round(float(median(values)), 2)
    return mean_val, median_val
