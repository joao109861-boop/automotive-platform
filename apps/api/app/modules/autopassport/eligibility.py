"""Serviço central de elegibilidade do AutoReport (Decisões D01 e A8).

Regras:
- D01: Elegível para veículos com até `max_age_years` (padrão 10) anos de fabricação,
  calculado SEMPRE a partir de `vehicles.manufacture_year` (nunca `model_year`).
  Ex.: em 2026, fabricação >= 2016 é elegível; 2015 tem 11 anos -> inelegível.
- A8: Além da idade, exige ao menos 1 categoria histórica real:
  * >= 2 leituras em `odometer_records`, OU
  * >= 2 snapshots/eventos comerciais (`listing_snapshots` / `vehicle_history_events`), OU
  * >= 1 manutenção ou inspeção documentada (`maintenance_records` / `vehicle_inspections`).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from app.core.config import get_settings

EligibilityStatus = Literal[
    "eligible",
    "ineligible_age_over_limit",
    "insufficient_history",
    "manufacture_year_unknown",
]


@dataclass(frozen=True)
class EligibilityResult:
    vehicle_id: str
    status: EligibilityStatus
    eligible: bool
    manufacture_year: int | None
    reference_year: int
    vehicle_age_years: int | None
    max_age_years: int
    is_within_age_limit: bool
    has_minimum_content: bool
    odometer_readings_count: int
    listing_snapshots_count: int
    history_events_count: int
    maintenance_records_count: int
    inspections_count: int
    photo_history_count: int
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "vehicleId": self.vehicle_id,
            "status": self.status,
            "eligible": self.eligible,
            "manufactureYear": self.manufacture_year,
            "referenceYear": self.reference_year,
            "vehicleAgeYears": self.vehicle_age_years,
            "maxAgeYears": self.max_age_years,
            "isWithinAgeLimit": self.is_within_age_limit,
            "hasMinimumContent": self.has_minimum_content,
            "odometerReadingsCount": self.odometer_readings_count,
            "listingSnapshotsCount": self.listing_snapshots_count,
            "historyEventsCount": self.history_events_count,
            "maintenanceRecordsCount": self.maintenance_records_count,
            "inspectionsCount": self.inspections_count,
            "photoHistoryCount": self.photo_history_count,
            "reason": self.reason,
        }


def evaluate_autoreport_eligibility(
    conn: Any,
    vehicle_id: str,
    *,
    max_age_years: int | None = None,
    reference_year: int | None = None,
) -> EligibilityResult:
    settings = get_settings()
    limit = int(
        max_age_years if max_age_years is not None else settings.autoreport_max_vehicle_age_years
    )
    ref_year = int(reference_year if reference_year is not None else datetime.now(UTC).year)

    veh_row = conn.execute(
        "SELECT manufacture_year FROM vehicles WHERE id = ?",
        (vehicle_id,),
    ).fetchone()
    mfg_year = int(veh_row[0]) if veh_row and veh_row[0] is not None else None

    odo_cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM odometer_records WHERE vehicle_id = ?",
            (vehicle_id,),
        ).fetchone()[0]
        or 0
    )
    snap_cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM listing_snapshots WHERE vehicle_id = ?",
            (vehicle_id,),
        ).fetchone()[0]
        or 0
    )
    evt_cnt = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM vehicle_history_events
            WHERE vehicle_id = ? AND status = 'active'
            """,
            (vehicle_id,),
        ).fetchone()[0]
        or 0
    )
    maint_cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM maintenance_records WHERE vehicle_id = ?",
            (vehicle_id,),
        ).fetchone()[0]
        or 0
    )
    insp_cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM vehicle_inspections WHERE vehicle_id = ? AND status = 'active'",
            (vehicle_id,),
        ).fetchone()[0]
        or 0
    )
    photo_cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM vehicle_photo_history WHERE vehicle_id = ? AND status = 'active'",
            (vehicle_id,),
        ).fetchone()[0]
        or 0
    )

    has_min_content = (
        odo_cnt >= 2
        or snap_cnt >= 2
        or evt_cnt >= 2
        or (maint_cnt + insp_cnt) >= 1
    )

    if mfg_year is None or mfg_year <= 0:
        return EligibilityResult(
            vehicle_id=vehicle_id,
            status="manufacture_year_unknown",
            eligible=False,
            manufacture_year=None,
            reference_year=ref_year,
            vehicle_age_years=None,
            max_age_years=limit,
            is_within_age_limit=False,
            has_minimum_content=has_min_content,
            odometer_readings_count=odo_cnt,
            listing_snapshots_count=snap_cnt,
            history_events_count=evt_cnt,
            maintenance_records_count=maint_cnt,
            inspections_count=insp_cnt,
            photo_history_count=photo_cnt,
            reason="Ano de fabricação desconhecido — confirme antes de ofertar o relatório.",
        )

    age_years = ref_year - mfg_year
    within_limit = 0 <= age_years <= limit
    if not within_limit:
        return EligibilityResult(
            vehicle_id=vehicle_id,
            status="ineligible_age_over_limit",
            eligible=False,
            manufacture_year=mfg_year,
            reference_year=ref_year,
            vehicle_age_years=age_years,
            max_age_years=limit,
            is_within_age_limit=False,
            has_minimum_content=has_min_content,
            odometer_readings_count=odo_cnt,
            listing_snapshots_count=snap_cnt,
            history_events_count=evt_cnt,
            maintenance_records_count=maint_cnt,
            inspections_count=insp_cnt,
            photo_history_count=photo_cnt,
            reason=(
                f"Veículo fabricado em {mfg_year} ({age_years} anos) excede o limite "
                f"comercial de {limit} anos de fabricação."
            ),
        )

    if not has_min_content:
        return EligibilityResult(
            vehicle_id=vehicle_id,
            status="insufficient_history",
            eligible=False,
            manufacture_year=mfg_year,
            reference_year=ref_year,
            vehicle_age_years=age_years,
            max_age_years=limit,
            is_within_age_limit=True,
            has_minimum_content=False,
            odometer_readings_count=odo_cnt,
            listing_snapshots_count=snap_cnt,
            history_events_count=evt_cnt,
            maintenance_records_count=maint_cnt,
            inspections_count=insp_cnt,
            photo_history_count=photo_cnt,
            reason="Histórico ainda insuficiente para compor um AutoReport comercial.",
        )

    return EligibilityResult(
        vehicle_id=vehicle_id,
        status="eligible",
        eligible=True,
        manufacture_year=mfg_year,
        reference_year=ref_year,
        vehicle_age_years=age_years,
        max_age_years=limit,
        is_within_age_limit=True,
        has_minimum_content=True,
        odometer_readings_count=odo_cnt,
        listing_snapshots_count=snap_cnt,
        history_events_count=evt_cnt,
        maintenance_records_count=maint_cnt,
        inspections_count=insp_cnt,
        photo_history_count=photo_cnt,
        reason="Veículo elegível para emissão de AutoReport.",
    )
