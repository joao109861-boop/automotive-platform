"""Repositório parametrizado para AutoPassport, Garagem, Manuais, Oficinas e Serviços."""

from __future__ import annotations

import json
import math
from datetime import UTC, datetime
from typing import Any, Literal, cast
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.garage_service.constants import (
    AUTHORIZED_MAINTENANCE_RULES,
    AUTHORIZED_MANUAL_EDITIONS,
    EXTERNAL_PAYMENT_NOTICE,
    ROLLBACK_REVIEW_NOTE,
    UNAVAILABLE_MANUAL_DISCLAIMER,
)
from app.modules.garage_service.schemas import (
    AppointmentCompleteRequest,
    AppointmentCreateRequest,
    AppointmentRead,
    EvidenceLevel,
    MaintenancePlanRead,
    MaintenanceProofStatus,
    MaintenanceRecordCreateRequest,
    MaintenanceRecordRead,
    MaintenanceRuleDueRead,
    ManualEditionRead,
    OdometerRecordCreateRequest,
    OdometerRecordRead,
    OwnershipTransferRequest,
    OwnershipTransferResponse,
    PassportRead,
    PlanRuleStatus,
    ServiceQuoteCreateRequest,
    ServiceQuoteRead,
    ServiceRequestCreateRequest,
    ServiceRequestRead,
    VehicleHistoryEventRead,
    WorkshopCatalogItemCreate,
    WorkshopCreateRequest,
    WorkshopRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.marketplace.schemas import CurrencyCode


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class GarageServiceRepository:
    """Orquestra Passaporte, Odômetro, Manuais Autorizados, Oficinas, Orçamentos e Agenda."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def ensure_authorized_manuals_seeded(self) -> None:
        """Popula manuais e intervalos autorizados somente para configurações existentes."""
        existing = self.conn.execute("SELECT COUNT(*) FROM maintenance_rules").fetchone()
        if existing and int(existing[0]) >= len(AUTHORIZED_MAINTENANCE_RULES):
            return

        now = _utc_now()
        cfg_rows = self.conn.execute("SELECT id FROM vehicle_configurations").fetchall()
        existing_cfgs = {str(r[0]) for r in cfg_rows}
        mkt_rows = self.conn.execute("SELECT code FROM markets").fetchall()
        existing_markets = {str(r[0]) for r in mkt_rows}

        if not existing_cfgs or not existing_markets:
            return

        def _seed() -> None:
            for man in AUTHORIZED_MANUAL_EDITIONS:
                if (
                    man["configuration_id"] not in existing_cfgs
                    or man["market_code"] not in existing_markets
                ):
                    continue
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO manual_editions (
                        id, configuration_id, market_code, title, edition_year,
                        official_source_url, distribution_policy_status,
                        is_verified_source, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 'authorized_fixture', 1, ?)
                    """,
                    (
                        man["id"],
                        man["configuration_id"],
                        man["market_code"],
                        man["title"],
                        man["edition_year"],
                        man["official_source_url"],
                        now,
                    ),
                )
            for rule in AUTHORIZED_MAINTENANCE_RULES:
                if rule["configuration_id"] not in existing_cfgs:
                    continue
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO maintenance_rules (
                        id, manual_edition_id, configuration_id, service_code, title, category,
                        interval_km, interval_months, severe_interval_km, severe_interval_months,
                        source_section_ref, is_authorized_fixture, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        rule["id"],
                        rule["manual_edition_id"],
                        rule["configuration_id"],
                        rule["service_code"],
                        rule["title"],
                        rule["category"],
                        rule["interval_km"],
                        rule["interval_months"],
                        rule["severe_interval_km"],
                        rule["severe_interval_months"],
                        rule["source_section_ref"],
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_seed)

    def _has_org_membership(self, organization_id: str, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM memberships
            WHERE organization_id = ? AND user_id = ? AND status = 'active'
            """,
            (organization_id, user_id),
        ).fetchone()
        return row is not None

    def _assert_vehicle_access(self, vehicle_id: str, user_id: str) -> tuple[Any, ...]:
        row = self.conn.execute(
            """
            SELECT v.id, v.configuration_id, v.owner_user_id, v.organization_id,
                   v.model_year, v.origin_market_code, v.current_odometer_km,
                   (SELECT vi.masked_value FROM vehicle_identifiers vi
                    WHERE vi.vehicle_id = v.id LIMIT 1),
                   v.status
            FROM vehicles v WHERE v.id = ?
            """,
            (vehicle_id,),
        ).fetchone()
        if row is None or str(row[8] or "") in ("provisional_draft", "merged_placeholder"):
            raise ResourceNotFoundError("Veículo físico não encontrado.")
        owner_id = str(row[2])
        org_id = str(row[3]) if row[3] is not None else None
        if owner_id != user_id and not (org_id and self._has_org_membership(org_id, user_id)):
            raise PermissionDeniedError("Acesso negado ao passaporte/veículo de outro titular.")
        return tuple(row)

    def _ensure_current_ownership_link(
        self, vehicle_id: str, owner_user_id: str, org_id: str | None
    ) -> None:
        row = self.conn.execute(
            "SELECT id FROM ownership_links WHERE vehicle_id = ? AND is_current = 1",
            (vehicle_id,),
        ).fetchone()
        if row is not None:
            return
        now = _utc_now()

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO ownership_links (
                    id, vehicle_id, owner_user_id, organization_id,
                    started_at, ended_at, is_current, transfer_note, created_at
                ) VALUES (?, ?, ?, ?, ?, NULL, 1, 'Vínculo inicial registrado', ?)
                """,
                (str(uuid4()), vehicle_id, owner_user_id, org_id, now, now),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)

    def _insert_odometer_internal(
        self,
        *,
        vehicle_id: str,
        user_id: str,
        reading_km: int,
        source_label: str,
        evidence_level: EvidenceLevel,
    ) -> OdometerRecordRead:
        now = _utc_now()
        max_row = self.conn.execute(
            "SELECT MAX(reading_km) FROM odometer_records WHERE vehicle_id = ?",
            (vehicle_id,),
        ).fetchone()
        veh_row = self.conn.execute(
            "SELECT current_odometer_km, organization_id FROM vehicles WHERE id = ?",
            (vehicle_id,),
        ).fetchone()
        prev_max = int(max_row[0]) if max_row and max_row[0] is not None else None
        curr_veh_km = int(veh_row[0]) if veh_row and veh_row[0] is not None else None
        effective_prev = max(
            [v for v in (prev_max, curr_veh_km) if v is not None], default=None
        )
        rollback_flagged = effective_prev is not None and reading_km < effective_prev
        review_note = ROLLBACK_REVIEW_NOTE if rollback_flagged else None
        rec_id = str(uuid4())
        org_id = str(veh_row[1]) if veh_row and veh_row[1] is not None else None

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO odometer_records (
                    id, vehicle_id, recorded_by_user_id, reading_km, recorded_at,
                    evidence_level, source_label, rollback_review_flagged, review_note, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rec_id,
                    vehicle_id,
                    user_id,
                    reading_km,
                    now,
                    evidence_level,
                    source_label.strip(),
                    1 if rollback_flagged else 0,
                    review_note,
                    now,
                ),
            )
            if not rollback_flagged:
                self.conn.execute(
                    "UPDATE vehicles SET current_odometer_km = ?, updated_at = ? WHERE id = ?",
                    (reading_km, now, vehicle_id),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO vehicle_history_events (
                        id, vehicle_id, actor_user_id, event_type, evidence_level,
                        title, summary, occurred_at, metadata_json, created_at
                    ) VALUES (?, ?, ?, 'odometer_review_flagged', ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        vehicle_id,
                        user_id,
                        evidence_level,
                        "Queda de quilometragem em revisão técnica",
                        ROLLBACK_REVIEW_NOTE,
                        now,
                        json.dumps({"reportedKm": reading_km, "previousKm": effective_prev}),
                        now,
                    ),
                )
                self.conn.execute(
                    """
                    INSERT INTO audit_logs (
                        id, actor_user_id, organization_id, action,
                        resource_type, resource_id, metadata_json, created_at
                    ) VALUES (?, ?, ?, 'odometer_rollback_review_flagged', 'vehicle', ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        user_id,
                        org_id,
                        vehicle_id,
                        json.dumps({"reportedKm": reading_km, "previousKm": effective_prev}),
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return OdometerRecordRead(
            id=rec_id,
            readingKm=reading_km,
            recordedAt=now,
            evidenceLevel=evidence_level,
            sourceLabel=source_label.strip(),
            rollbackReviewFlagged=rollback_flagged,
            reviewNote=review_note,
        )

    def get_vehicle_passport(self, vehicle_id: str, user_id: str) -> PassportRead:
        vrow = self._assert_vehicle_access(vehicle_id, user_id)
        self._ensure_current_ownership_link(
            vehicle_id, str(vrow[2]), str(vrow[3]) if vrow[3] is not None else None
        )
        prev_owners_row = self.conn.execute(
            "SELECT COUNT(*) FROM ownership_links WHERE vehicle_id = ? AND is_current = 0",
            (vehicle_id,),
        ).fetchone()
        odo_rows = self.conn.execute(
            """
            SELECT id, reading_km, recorded_at, evidence_level, source_label,
                   rollback_review_flagged, review_note
            FROM odometer_records WHERE vehicle_id = ?
            ORDER BY recorded_at DESC
            """,
            (vehicle_id,),
        ).fetchall()
        maint_rows = self.conn.execute(
            """
            SELECT id, vehicle_id, workshop_id, service_code, title, category,
                   performed_at, odometer_km, total_cost_minor, currency_code,
                   evidence_level, proof_document_ref, warranty_days, notes
            FROM maintenance_records WHERE vehicle_id = ?
            ORDER BY performed_at DESC, created_at DESC
            """,
            (vehicle_id,),
        ).fetchall()
        evt_rows = self.conn.execute(
            """
            SELECT id, event_type, evidence_level, title, summary, occurred_at
            FROM vehicle_history_events WHERE vehicle_id = ?
            ORDER BY occurred_at DESC, created_at DESC
            """,
            (vehicle_id,),
        ).fetchall()

        odo_list = [
            OdometerRecordRead(
                id=str(o[0]),
                readingKm=int(o[1]),
                recordedAt=str(o[2]),
                evidenceLevel=cast(EvidenceLevel, str(o[3])),
                sourceLabel=str(o[4]),
                rollbackReviewFlagged=bool(o[5]),
                reviewNote=str(o[6]) if o[6] is not None else None,
            )
            for o in odo_rows
        ]
        return PassportRead(
            vehicleId=str(vrow[0]),
            configurationId=str(vrow[1]) if vrow[1] is not None else None,
            maskedIdentifier=str(vrow[7]) if vrow[7] is not None else "Sem identificador",
            modelYear=int(vrow[4]),
            originMarketCode=str(vrow[5]),
            currentOdometerKm=int(vrow[6]) if vrow[6] is not None else None,
            hasRollbackReviewFlag=any(o.rollback_review_flagged for o in odo_list),
            previousOwnersCount=int(prev_owners_row[0]) if prev_owners_row else 0,
            previousOwnerIdentityProtected=True,
            odometerRecords=odo_list,
            maintenanceRecords=[
                MaintenanceRecordRead(
                    id=str(m[0]),
                    vehicleId=str(m[1]),
                    workshopId=str(m[2]) if m[2] is not None else None,
                    serviceCode=str(m[3]) if m[3] is not None else None,
                    title=str(m[4]),
                    category=str(m[5]),
                    performedAt=str(m[6]),
                    odometerKm=int(m[7]) if m[7] is not None else None,
                    totalCostMinor=int(m[8]) if m[8] is not None else None,
                    currencyCode=cast(CurrencyCode, str(m[9])),
                    evidenceLevel=cast(EvidenceLevel, str(m[10])),
                    proofDocumentRef=str(m[11]) if m[11] is not None else None,
                    warrantyDays=int(m[12]) if m[12] is not None else None,
                    notes=str(m[13]) if m[13] is not None else None,
                )
                for m in maint_rows
            ],
            historyEvents=[
                VehicleHistoryEventRead(
                    id=str(e[0]),
                    eventType=str(e[1]),
                    evidenceLevel=cast(EvidenceLevel, str(e[2])),
                    title=str(e[3]),
                    summary=str(e[4]),
                    occurredAt=str(e[5]),
                )
                for e in evt_rows
            ],
        )

    def record_odometer(
        self, vehicle_id: str, user_id: str, payload: OdometerRecordCreateRequest
    ) -> OdometerRecordRead:
        self._assert_vehicle_access(vehicle_id, user_id)
        return self._insert_odometer_internal(
            vehicle_id=vehicle_id,
            user_id=user_id,
            reading_km=payload.reading_km,
            source_label=payload.source_label,
            evidence_level=payload.evidence_level,
        )

    def transfer_vehicle_ownership(
        self, vehicle_id: str, user_id: str, payload: OwnershipTransferRequest
    ) -> OwnershipTransferResponse:
        vrow = self._assert_vehicle_access(vehicle_id, user_id)
        self._ensure_current_ownership_link(
            vehicle_id, str(vrow[2]), str(vrow[3]) if vrow[3] is not None else None
        )
        new_user = self.conn.execute(
            "SELECT id FROM user WHERE LOWER(email) = LOWER(?)",
            (payload.new_owner_email.strip(),),
        ).fetchone()
        if new_user is None:
            raise ResourceNotFoundError("Destinatário não encontrado pelo e-mail informado.")
        new_owner_id = str(new_user[0])
        if new_owner_id == str(vrow[2]):
            raise BusinessRuleError("O destinatário já é o titular atual do veículo.")
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                UPDATE ownership_links
                SET is_current = 0, ended_at = ?
                WHERE vehicle_id = ? AND is_current = 1
                """,
                (now, vehicle_id),
            )
            self.conn.execute(
                """
                INSERT INTO ownership_links (
                    id, vehicle_id, owner_user_id, organization_id,
                    started_at, ended_at, is_current, transfer_note, created_at
                ) VALUES (?, ?, ?, NULL, ?, NULL, 1, ?, ?)
                """,
                (
                    str(uuid4()),
                    vehicle_id,
                    new_owner_id,
                    now,
                    payload.transfer_note.strip()
                    if payload.transfer_note
                    else "Transferência de titularidade",
                    now,
                ),
            )
            self.conn.execute(
                """
                UPDATE vehicles
                SET owner_user_id = ?, organization_id = NULL, updated_at = ?
                WHERE id = ?
                """,
                (new_owner_id, now, vehicle_id),
            )
            self.conn.execute(
                """
                INSERT INTO vehicle_history_events (
                    id, vehicle_id, actor_user_id, event_type, evidence_level,
                    title, summary, occurred_at, metadata_json, created_at
                ) VALUES (?, ?, NULL, 'ownership_transferred', 'documented', ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    vehicle_id,
                    "Transferência de titularidade registrada",
                    (
                        "Vínculo transferido preservando integralmente o histórico técnico "
                        "e protegendo dados pessoais do proprietário anterior."
                    ),
                    now,
                    json.dumps({"previousOwnerIdentityProtected": True}),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return OwnershipTransferResponse(
            vehicleId=vehicle_id,
            transferred=True,
            previousOwnerIdentityProtected=True,
            historyPreserved=True,
        )

    def get_maintenance_plan(
        self,
        vehicle_id: str,
        user_id: str,
        *,
        monthly_km: int = 1200,
        severe_usage: bool = False,
    ) -> MaintenancePlanRead:
        self.ensure_authorized_manuals_seeded()
        vrow = self._assert_vehicle_access(vehicle_id, user_id)
        cfg_id = str(vrow[1]) if vrow[1] is not None else None
        current_km = int(vrow[6]) if vrow[6] is not None else None

        if not cfg_id:
            return MaintenancePlanRead(
                vehicleId=vehicle_id,
                configurationId=None,
                planStatus="unavailable_no_authorized_manual",
                currentOdometerKm=current_km,
                monthlyKm=monthly_km,
                severeUsage=severe_usage,
                manualEdition=None,
                rules=[],
                disclaimer=UNAVAILABLE_MANUAL_DISCLAIMER,
            )

        man_row = self.conn.execute(
            """
            SELECT id, title, edition_year, market_code, official_source_url,
                   distribution_policy_status
            FROM manual_editions WHERE configuration_id = ? LIMIT 1
            """,
            (cfg_id,),
        ).fetchone()
        rule_rows = self.conn.execute(
            """
            SELECT service_code, title, category, interval_km, interval_months,
                   severe_interval_km, severe_interval_months, source_section_ref
            FROM maintenance_rules WHERE configuration_id = ?
            ORDER BY interval_km ASC
            """,
            (cfg_id,),
        ).fetchall()

        if not rule_rows or man_row is None:
            return MaintenancePlanRead(
                vehicleId=vehicle_id,
                configurationId=cfg_id,
                planStatus="unavailable_no_authorized_manual",
                currentOdometerKm=current_km,
                monthlyKm=monthly_km,
                severeUsage=severe_usage,
                manualEdition=None,
                rules=[],
                disclaimer=UNAVAILABLE_MANUAL_DISCLAIMER,
            )

        rules_due: list[MaintenanceRuleDueRead] = []
        effective_km = current_km if current_km is not None else 0

        for rr in rule_rows:
            svc_code = str(rr[0])
            interval_km = int(rr[5]) if severe_usage and rr[5] is not None else int(rr[3])
            interval_months = int(rr[6]) if severe_usage and rr[6] is not None else int(rr[4])

            rec = self.conn.execute(
                """
                SELECT odometer_km, performed_at, evidence_level
                FROM maintenance_records
                WHERE vehicle_id = ? AND service_code = ?
                ORDER BY performed_at DESC, created_at DESC LIMIT 1
                """,
                (vehicle_id, svc_code),
            ).fetchone()

            last_km = int(rec[0]) if rec and rec[0] is not None else None
            last_at = str(rec[1]) if rec else None
            evidence = str(rec[2]) if rec else None

            proof_status: MaintenanceProofStatus = (
                "confirmed"
                if evidence in ("documented", "partner_verified", "inspected")
                else "unconfirmed_no_proof"
            )

            next_due_km = (last_km if last_km is not None else 0) + interval_km
            while next_due_km <= 0:
                next_due_km += interval_km
            km_remaining = next_due_km - effective_km
            projected_months = max(0, math.ceil(km_remaining / max(100, monthly_km)))

            if last_km is None and proof_status == "unconfirmed_no_proof":
                if effective_km >= interval_km:
                    rule_status: PlanRuleStatus = "overdue"
                elif interval_km - effective_km <= 2000:
                    rule_status = "due_soon"
                else:
                    rule_status = "unconfirmed_no_history"
            elif km_remaining <= 0:
                rule_status = "overdue"
            elif km_remaining <= 2000:
                rule_status = "due_soon"
            else:
                rule_status = "upcoming"

            rules_due.append(
                MaintenanceRuleDueRead(
                    serviceCode=svc_code,
                    title=str(rr[1]),
                    category=str(rr[2]),
                    intervalKm=interval_km,
                    intervalMonths=interval_months,
                    severeUsageApplied=severe_usage,
                    lastPerformedKm=last_km,
                    lastPerformedAt=last_at,
                    nextDueKm=next_due_km,
                    kmRemaining=km_remaining,
                    projectedMonthsToDue=projected_months,
                    proofStatus=proof_status,
                    status=rule_status,
                    sourceSectionRef=str(rr[7]) if rr[7] is not None else None,
                )
            )

        return MaintenancePlanRead(
            vehicleId=vehicle_id,
            configurationId=cfg_id,
            planStatus="available_authorized",
            currentOdometerKm=current_km,
            monthlyKm=monthly_km,
            severeUsage=severe_usage,
            manualEdition=ManualEditionRead(
                id=str(man_row[0]),
                title=str(man_row[1]),
                editionYear=int(man_row[2]),
                marketCode=str(man_row[3]),
                officialSourceUrl=str(man_row[4]) if man_row[4] is not None else None,
                distributionPolicyStatus=str(man_row[5]),
            ),
            rules=rules_due,
            disclaimer=(
                "Projeção calculada por km e meses com base em fixture autorizada e "
                "quilometragem mensal editável. Itens sem comprovante permanecem "
                "'unconfirmed_no_proof'."
            ),
        )

    def create_maintenance_record(
        self, vehicle_id: str, user_id: str, payload: MaintenanceRecordCreateRequest
    ) -> MaintenanceRecordRead:
        self._assert_vehicle_access(vehicle_id, user_id)
        rec_id = str(uuid4())
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO maintenance_records (
                    id, vehicle_id, owner_user_id, workshop_id, service_code, title,
                    category, performed_at, odometer_km, total_cost_minor, currency_code,
                    evidence_level, proof_document_ref, warranty_days, notes, created_at
                ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
                """,
                (
                    rec_id,
                    vehicle_id,
                    user_id,
                    payload.service_code,
                    payload.title.strip(),
                    payload.category.strip(),
                    payload.performed_at,
                    payload.odometer_km,
                    payload.total_cost_minor,
                    payload.currency_code,
                    payload.evidence_level,
                    payload.proof_document_ref,
                    payload.notes.strip() if payload.notes else None,
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO vehicle_history_events (
                    id, vehicle_id, actor_user_id, event_type, evidence_level,
                    title, summary, occurred_at, metadata_json, created_at
                ) VALUES (?, ?, ?, 'maintenance_recorded', ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    vehicle_id,
                    user_id,
                    payload.evidence_level,
                    payload.title.strip(),
                    f"Manutenção registrada ({payload.evidence_level}).",
                    payload.performed_at,
                    json.dumps({"serviceCode": payload.service_code}),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        if payload.odometer_km is not None:
            self._insert_odometer_internal(
                vehicle_id=vehicle_id,
                user_id=user_id,
                reading_km=payload.odometer_km,
                source_label=f"Manutenção: {payload.title.strip()}",
                evidence_level=payload.evidence_level,
            )

        return MaintenanceRecordRead(
            id=rec_id,
            vehicleId=vehicle_id,
            workshopId=None,
            serviceCode=payload.service_code,
            title=payload.title.strip(),
            category=payload.category.strip(),
            performedAt=payload.performed_at,
            odometerKm=payload.odometer_km,
            totalCostMinor=payload.total_cost_minor,
            currencyCode=payload.currency_code,
            evidenceLevel=payload.evidence_level,
            proofDocumentRef=payload.proof_document_ref,
            warrantyDays=None,
            notes=payload.notes.strip() if payload.notes else None,
        )

    def create_workshop(self, user_id: str, payload: WorkshopCreateRequest) -> WorkshopRead:
        org = self.conn.execute(
            "SELECT org_type FROM organizations WHERE id = ?",
            (payload.organization_id,),
        ).fetchone()
        if org is None:
            raise ResourceNotFoundError("Organização não encontrada.")
        if str(org[0]) != "workshop":
            raise PermissionDeniedError("Organização precisa ser do tipo workshop.")
        if not self._has_org_membership(payload.organization_id, user_id):
            raise PermissionDeniedError("Sem vínculo ativo na organização workshop.")

        existing = self.conn.execute(
            "SELECT id FROM workshops WHERE organization_id = ?",
            (payload.organization_id,),
        ).fetchone()
        if existing is not None:
            raise BusinessRuleError("Esta organização já possui oficina cadastrada.")

        ws_id = str(uuid4())
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO workshops (
                    id, organization_id, owner_user_id, name, country_code, city,
                    region_label, commercial_address, provider_categories_json,
                    certifications_json, monthly_subscription_status, is_active,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active_sandbox', 1, ?, ?)
                """,
                (
                    ws_id,
                    payload.organization_id,
                    user_id,
                    payload.name.strip(),
                    payload.country_code,
                    payload.city.strip(),
                    payload.region_label.strip(),
                    payload.commercial_address.strip() if payload.commercial_address else None,
                    json.dumps(payload.provider_categories),
                    json.dumps(payload.certifications),
                    now,
                    now,
                ),
            )
            for mk in payload.specialized_makes:
                self.conn.execute(
                    """
                    INSERT INTO workshop_specializations (
                        id, workshop_id, make_name, model_name, system_category, notes, created_at
                    ) VALUES (?, ?, ?, NULL, ?, NULL, ?)
                    """,
                    (
                        str(uuid4()),
                        ws_id,
                        mk.strip(),
                        payload.provider_categories[0],
                        now,
                    ),
                )
            for svc in payload.services:
                self.conn.execute(
                    """
                    INSERT INTO service_catalog (
                        id, workshop_id, service_code, title, category,
                        estimated_duration_minutes, reference_price_minor,
                        currency_code, warranty_days, is_active
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
                    """,
                    (
                        str(uuid4()),
                        ws_id,
                        svc.service_code,
                        svc.title.strip(),
                        svc.category.strip(),
                        svc.estimated_duration_minutes,
                        svc.reference_price_minor,
                        svc.currency_code,
                        svc.warranty_days,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return self._read_workshop_by_id(ws_id)

    def _read_workshop_by_id(self, workshop_id: str) -> WorkshopRead:
        w = self.conn.execute(
            """
            SELECT id, organization_id, name, country_code, city, region_label,
                   commercial_address, provider_categories_json, certifications_json,
                   monthly_subscription_status
            FROM workshops WHERE id = ?
            """,
            (workshop_id,),
        ).fetchone()
        if w is None:
            raise ResourceNotFoundError("Oficina não encontrada.")
        specs = self.conn.execute(
            "SELECT DISTINCT make_name FROM workshop_specializations WHERE workshop_id = ? "
            "AND make_name IS NOT NULL",
            (workshop_id,),
        ).fetchall()
        cat_rows = self.conn.execute(
            """
            SELECT service_code, title, category, estimated_duration_minutes,
                   reference_price_minor, currency_code, warranty_days
            FROM service_catalog WHERE workshop_id = ? AND is_active = 1
            """,
            (workshop_id,),
        ).fetchall()
        return WorkshopRead(
            id=str(w[0]),
            organizationId=str(w[1]),
            name=str(w[2]),
            countryCode=str(w[3]),
            city=str(w[4]),
            regionLabel=str(w[5]),
            commercialAddress=str(w[6]) if w[6] is not None else None,
            providerCategories=[str(x) for x in json.loads(str(w[7]))],
            certifications=[str(x) for x in json.loads(str(w[8]))],
            specializedMakes=[str(s[0]) for s in specs],
            services=[
                WorkshopCatalogItemCreate(
                    serviceCode=str(c[0]),
                    title=str(c[1]),
                    category=str(c[2]),
                    estimatedDurationMinutes=int(c[3]),
                    referencePriceMinor=int(c[4]) if c[4] is not None else None,
                    currencyCode=cast(CurrencyCode, str(c[5])),
                    warrantyDays=int(c[6]),
                )
                for c in cat_rows
            ],
            monthlySubscriptionStatus=str(w[9]),
            externalPaymentNotice=EXTERNAL_PAYMENT_NOTICE,
        )

    def list_workshops(
        self,
        *,
        country_code: str | None = None,
        city: str | None = None,
        category: str | None = None,
    ) -> list[WorkshopRead]:
        rows = self.conn.execute(
            "SELECT id FROM workshops WHERE is_active = 1 ORDER BY created_at DESC"
        ).fetchall()
        results: list[WorkshopRead] = []
        for r in rows:
            ws = self._read_workshop_by_id(str(r[0]))
            if country_code and ws.country_code != country_code:
                continue
            if city and city.strip().lower() not in ws.city.lower():
                continue
            if category and category not in ws.provider_categories:
                continue
            results.append(ws)
        return results

    def _get_user_workshop_ids(self, user_id: str) -> list[str]:
        rows = self.conn.execute(
            """
            SELECT w.id
            FROM workshops w
            JOIN memberships m ON m.organization_id = w.organization_id
            WHERE m.user_id = ? AND m.status = 'active' AND w.is_active = 1
            """,
            (user_id,),
        ).fetchall()
        return [str(r[0]) for r in rows]

    def create_service_request(
        self, user_id: str, payload: ServiceRequestCreateRequest
    ) -> ServiceRequestRead:
        vrow = self._assert_vehicle_access(payload.vehicle_id, user_id)
        req_id = str(uuid4())
        now = _utc_now()
        odo = payload.odometer_km if payload.odometer_km is not None else vrow[6]

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO service_requests (
                    id, vehicle_id, requester_user_id, category, title, description,
                    country_code, city, preferred_date, odometer_km,
                    authorized_share_vehicle_history, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
                """,
                (
                    req_id,
                    payload.vehicle_id,
                    user_id,
                    payload.category.strip(),
                    payload.title.strip(),
                    payload.description.strip(),
                    payload.country_code,
                    payload.city.strip(),
                    payload.preferred_date,
                    odo,
                    1 if payload.authorized_share_vehicle_history else 0,
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        return self.get_service_request_detail(req_id, user_id)

    def _read_quotes_for_request(self, request_id: str) -> list[ServiceQuoteRead]:
        rows = self.conn.execute(
            """
            SELECT q.id, q.service_request_id, q.workshop_id, w.name,
                   q.parts_cost_minor, q.labor_cost_minor, q.total_cost_minor,
                   q.currency_code, q.estimated_days, q.warranty_days, q.notes,
                   q.status, q.payment_notice, q.created_at
            FROM service_quotes q
            JOIN workshops w ON w.id = q.workshop_id
            WHERE q.service_request_id = ?
            ORDER BY q.total_cost_minor ASC, q.created_at ASC
            """,
            (request_id,),
        ).fetchall()
        return [
            ServiceQuoteRead(
                id=str(q[0]),
                serviceRequestId=str(q[1]),
                workshopId=str(q[2]),
                workshopName=str(q[3]),
                partsCostMinor=int(q[4]),
                laborCostMinor=int(q[5]),
                totalCostMinor=int(q[6]),
                currencyCode=cast(CurrencyCode, str(q[7])),
                estimatedDays=int(q[8]),
                warrantyDays=int(q[9]),
                notes=str(q[10]) if q[10] is not None else None,
                status=str(q[11]),
                paymentNotice=str(q[12]),
                createdAt=str(q[13]),
            )
            for q in rows
        ]

    def get_service_request_detail(self, request_id: str, user_id: str) -> ServiceRequestRead:
        r = self.conn.execute(
            """
            SELECT sr.id, sr.vehicle_id, sr.requester_user_id, sr.category, sr.title,
                   sr.description, sr.country_code, sr.city, sr.preferred_date,
                   sr.odometer_km, sr.status, sr.created_at,
                   (SELECT vi.masked_value FROM vehicle_identifiers vi
                    WHERE vi.vehicle_id = sr.vehicle_id LIMIT 1)
            FROM service_requests sr WHERE sr.id = ?
            """,
            (request_id,),
        ).fetchone()
        if r is None:
            raise ResourceNotFoundError("Solicitação de serviço não encontrada.")
        ws_ids = self._get_user_workshop_ids(user_id)
        if str(r[2]) != user_id and not ws_ids:
            raise PermissionDeniedError("Acesso negado à solicitação de serviço.")

        return ServiceRequestRead(
            id=str(r[0]),
            vehicleId=str(r[1]),
            maskedIdentifier=str(r[12]) if r[12] is not None else "Sem identificador",
            category=str(r[3]),
            title=str(r[4]),
            description=str(r[5]),
            countryCode=str(r[6]),
            city=str(r[7]),
            preferredDate=str(r[8]) if r[8] is not None else None,
            odometerKm=int(r[9]) if r[9] is not None else None,
            status=str(r[10]),
            quotes=self._read_quotes_for_request(str(r[0])),
            createdAt=str(r[11]),
        )

    def list_service_requests(
        self, user_id: str, *, scope: Literal["mine", "workshop"] = "mine"
    ) -> list[ServiceRequestRead]:
        if scope == "workshop":
            ws_ids = self._get_user_workshop_ids(user_id)
            if not ws_ids:
                raise PermissionDeniedError(
                    "Visualização de demandas é restrita a oficinas/prestadores ativos."
                )
            rows = self.conn.execute(
                """
                SELECT sr.id, sr.vehicle_id, sr.category, sr.title, sr.description,
                       sr.country_code, sr.city, sr.preferred_date, sr.odometer_km,
                       sr.status, sr.created_at,
                       (SELECT vi.masked_value FROM vehicle_identifiers vi
                        WHERE vi.vehicle_id = sr.vehicle_id LIMIT 1)
                FROM service_requests sr
                ORDER BY sr.created_at DESC
                """
            ).fetchall()
        else:
            rows = self.conn.execute(
                """
                SELECT sr.id, sr.vehicle_id, sr.category, sr.title, sr.description,
                       sr.country_code, sr.city, sr.preferred_date, sr.odometer_km,
                       sr.status, sr.created_at,
                       (SELECT vi.masked_value FROM vehicle_identifiers vi
                        WHERE vi.vehicle_id = sr.vehicle_id LIMIT 1)
                FROM service_requests sr
                WHERE sr.requester_user_id = ?
                ORDER BY sr.created_at DESC
                """,
                (user_id,),
            ).fetchall()

        return [
            ServiceRequestRead(
                id=str(r[0]),
                vehicleId=str(r[1]),
                maskedIdentifier=str(r[11]) if r[11] is not None else "Sem identificador",
                category=str(r[2]),
                title=str(r[3]),
                description=str(r[4]),
                countryCode=str(r[5]),
                city=str(r[6]),
                preferredDate=str(r[7]) if r[7] is not None else None,
                odometerKm=int(r[8]) if r[8] is not None else None,
                status=str(r[9]),
                quotes=self._read_quotes_for_request(str(r[0])),
                createdAt=str(r[10]),
            )
            for r in rows
        ]

    def submit_service_quote(
        self, request_id: str, user_id: str, payload: ServiceQuoteCreateRequest
    ) -> ServiceQuoteRead:
        ws_ids = self._get_user_workshop_ids(user_id)
        if payload.workshop_id not in ws_ids:
            raise PermissionDeniedError("Sem vínculo ativo na oficina informada.")
        req = self.conn.execute(
            "SELECT requester_user_id, title, status FROM service_requests WHERE id = ?",
            (request_id,),
        ).fetchone()
        if req is None:
            raise ResourceNotFoundError("Solicitação de serviço não encontrada.")
        if str(req[2]) in ("completed", "cancelled"):
            raise BusinessRuleError("Solicitação encerrada não aceita novos orçamentos.")

        total_minor = payload.parts_cost_minor + payload.labor_cost_minor
        quote_id = str(uuid4())
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO service_quotes (
                    id, service_request_id, workshop_id, responder_user_id,
                    parts_cost_minor, labor_cost_minor, total_cost_minor,
                    currency_code, estimated_days, warranty_days, notes, status,
                    payment_notice, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?)
                """,
                (
                    quote_id,
                    request_id,
                    payload.workshop_id,
                    user_id,
                    payload.parts_cost_minor,
                    payload.labor_cost_minor,
                    total_minor,
                    payload.currency_code,
                    payload.estimated_days,
                    payload.warranty_days,
                    payload.notes.strip() if payload.notes else None,
                    EXTERNAL_PAYMENT_NOTICE,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                "UPDATE service_requests SET status = 'quoted', updated_at = ? WHERE id = ?",
                (now, request_id),
            )
            self.conn.execute(
                """
                INSERT INTO notifications (
                    id, user_id, category, title, body, entity_type, entity_id, is_read, created_at
                ) VALUES (?, ?, 'service_quote_received', ?, ?, 'service_request', ?, 0, ?)
                """,
                (
                    str(uuid4()),
                    str(req[0]),
                    "Novo orçamento de oficina recebido",
                    f"Orçamento recebido para '{str(req[1])}'.",
                    request_id,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        quotes = self._read_quotes_for_request(request_id)
        for q in quotes:
            if q.id == quote_id:
                return q
        raise ResourceNotFoundError("Orçamento não encontrado.")

    def create_appointment(
        self, user_id: str, payload: AppointmentCreateRequest
    ) -> AppointmentRead:
        sr = self.conn.execute(
            "SELECT vehicle_id, requester_user_id FROM service_requests WHERE id = ?",
            (payload.service_request_id,),
        ).fetchone()
        if sr is None:
            raise ResourceNotFoundError("Solicitação de serviço não encontrada.")
        if str(sr[1]) != user_id:
            raise PermissionDeniedError("Apenas o solicitante pode agendar o serviço.")

        qt = self.conn.execute(
            """
            SELECT service_request_id, workshop_id FROM service_quotes WHERE id = ?
            """,
            (payload.service_quote_id,),
        ).fetchone()
        if qt is None or str(qt[0]) != payload.service_request_id:
            raise BusinessRuleError("Orçamento não pertence à solicitação informada.")

        appt_id = str(uuid4())
        ws_id = str(qt[1])
        now = _utc_now()

        def _tx() -> None:
            self.conn.execute(
                "UPDATE service_quotes SET status = 'selected', updated_at = ? WHERE id = ?",
                (now, payload.service_quote_id),
            )
            self.conn.execute(
                """
                UPDATE service_quotes SET status = 'rejected', updated_at = ?
                WHERE service_request_id = ? AND id != ?
                """,
                (now, payload.service_request_id, payload.service_quote_id),
            )
            self.conn.execute(
                "UPDATE service_requests SET status = 'scheduled', updated_at = ? WHERE id = ?",
                (now, payload.service_request_id),
            )
            self.conn.execute(
                """
                INSERT INTO appointments (
                    id, service_request_id, service_quote_id, workshop_id, vehicle_id,
                    requester_user_id, scheduled_for, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)
                """,
                (
                    appt_id,
                    payload.service_request_id,
                    payload.service_quote_id,
                    ws_id,
                    str(sr[0]),
                    user_id,
                    payload.scheduled_for.strip(),
                    now,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        for item in self.list_appointments(user_id):
            if item.id == appt_id:
                return item
        raise ResourceNotFoundError("Agendamento não encontrado.")

    def list_appointments(self, user_id: str) -> list[AppointmentRead]:
        ws_ids = self._get_user_workshop_ids(user_id)
        rows = self.conn.execute(
            """
            SELECT a.id, a.service_request_id, a.service_quote_id, a.workshop_id, w.name,
                   a.vehicle_id, a.scheduled_for, a.status, a.completion_odometer_km,
                   a.proof_reference, a.maintenance_record_id, a.created_at,
                   a.requester_user_id
            FROM appointments a
            JOIN workshops w ON w.id = a.workshop_id
            ORDER BY a.created_at DESC
            """
        ).fetchall()
        results: list[AppointmentRead] = []
        for a in rows:
            if str(a[12]) != user_id and str(a[3]) not in ws_ids:
                continue
            results.append(
                AppointmentRead(
                    id=str(a[0]),
                    serviceRequestId=str(a[1]),
                    serviceQuoteId=str(a[2]),
                    workshopId=str(a[3]),
                    workshopName=str(a[4]),
                    vehicleId=str(a[5]),
                    scheduledFor=str(a[6]),
                    status=str(a[7]),
                    completionOdometerKm=int(a[8]) if a[8] is not None else None,
                    proofReference=str(a[9]) if a[9] is not None else None,
                    maintenanceRecordId=str(a[10]) if a[10] is not None else None,
                    paymentNotice=EXTERNAL_PAYMENT_NOTICE,
                    createdAt=str(a[11]),
                )
            )
        return results

    def complete_appointment(
        self, appointment_id: str, user_id: str, payload: AppointmentCompleteRequest
    ) -> AppointmentRead:
        appt = self.conn.execute(
            """
            SELECT a.service_request_id, a.service_quote_id, a.workshop_id, a.vehicle_id,
                   a.requester_user_id, a.status, sr.title, sr.category,
                   q.total_cost_minor, q.currency_code, q.warranty_days, w.name
            FROM appointments a
            JOIN service_requests sr ON sr.id = a.service_request_id
            JOIN service_quotes q ON q.id = a.service_quote_id
            JOIN workshops w ON w.id = a.workshop_id
            WHERE a.id = ?
            """,
            (appointment_id,),
        ).fetchone()
        if appt is None:
            raise ResourceNotFoundError("Agendamento não encontrado.")
        ws_ids = self._get_user_workshop_ids(user_id)
        if str(appt[2]) not in ws_ids:
            raise PermissionDeniedError("Apenas a oficina parceira pode concluir o atendimento.")
        if str(appt[5]) == "completed":
            raise BusinessRuleError("Atendimento já foi concluído anteriormente.")

        maint_id = str(uuid4())
        now = _utc_now()
        service_code = payload.service_code or (
            "oil_filters" if str(appt[7]) == "mechanics" else None
        )

        def _tx() -> None:
            self.conn.execute(
                """
                INSERT INTO maintenance_records (
                    id, vehicle_id, owner_user_id, workshop_id, service_code, title,
                    category, performed_at, odometer_km, total_cost_minor, currency_code,
                    evidence_level, proof_document_ref, warranty_days, notes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'partner_verified', ?, ?, ?, ?)
                """,
                (
                    maint_id,
                    str(appt[3]),
                    str(appt[4]),
                    str(appt[2]),
                    service_code,
                    str(appt[6]),
                    str(appt[7]),
                    now,
                    payload.completion_odometer_km,
                    int(appt[8]),
                    str(appt[9]),
                    payload.proof_reference,
                    int(appt[10]),
                    payload.completion_notes.strip() if payload.completion_notes else None,
                    now,
                ),
            )
            self.conn.execute(
                """
                UPDATE appointments
                SET status = 'completed', completion_odometer_km = ?,
                    completion_notes = ?, proof_reference = ?,
                    maintenance_record_id = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.completion_odometer_km,
                    payload.completion_notes.strip() if payload.completion_notes else None,
                    payload.proof_reference,
                    maint_id,
                    now,
                    appointment_id,
                ),
            )
            self.conn.execute(
                "UPDATE service_requests SET status = 'completed', updated_at = ? WHERE id = ?",
                (now, str(appt[0])),
            )
            self.conn.execute(
                """
                INSERT INTO vehicle_history_events (
                    id, vehicle_id, actor_user_id, event_type, evidence_level,
                    title, summary, occurred_at, metadata_json, created_at
                ) VALUES (?, ?, ?, 'workshop_service_completed', 'partner_verified', ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    str(appt[3]),
                    user_id,
                    str(appt[6]),
                    f"Serviço concluído e comprovado pela oficina {str(appt[11])}.",
                    now,
                    json.dumps(
                        {
                            "workshopId": str(appt[2]),
                            "maintenanceRecordId": maint_id,
                            "proofReference": payload.proof_reference,
                        }
                    ),
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO notifications (
                    id, user_id, category, title, body, entity_type, entity_id, is_read, created_at
                ) VALUES (?, ?, 'service_completed', ?, ?, 'vehicle', ?, 0, ?)
                """,
                (
                    str(uuid4()),
                    str(appt[4]),
                    "Serviço concluído no AutoPassport",
                    f"Manutenção '{str(appt[6])}' comprovada por {str(appt[11])}.",
                    str(appt[3]),
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_tx)
        if payload.completion_odometer_km is not None:
            self._insert_odometer_internal(
                vehicle_id=str(appt[3]),
                user_id=user_id,
                reading_km=payload.completion_odometer_km,
                source_label=f"Oficina: {str(appt[11])}",
                evidence_level="partner_verified",
            )

        for item in self.list_appointments(user_id):
            if item.id == appointment_id:
                return item
        raise ResourceNotFoundError("Agendamento não encontrado após conclusão.")
