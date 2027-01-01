"""Repositório do módulo AutoPassport (Fase 3): auditoria admin, inspeções e contestações."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.autopassport.eligibility import evaluate_autoreport_eligibility
from app.modules.autopassport.schemas import (
    AdminAutoPassportOverviewRead,
    AdminVehicleLookupRequest,
    AdminVehicleTimelineRead,
    AutoPassportEligibilityRead,
    AutoPassportOperationalMetricsRead,
    DisputeCreateRequest,
    DisputeRead,
    DisputeResolveRequest,
    FlaggedOdometerRead,
    IdentityAuditRead,
    IdentityAuditReviewRequest,
    InspectionCreateRequest,
    InspectionMeasurementRead,
    InspectionRead,
)
from app.modules.identity.repository import (
    BusinessRuleError,
    IdentityRepository,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.vehicle_master.normalization import (
    IdentifierValidationError,
    validate_and_mask_identifier,
)


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class AutoPassportRepository:
    """Operações de elegibilidade, auditoria admin, inspeções e contestações."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _is_admin(self, user_id: str) -> bool:
        row = self.conn.execute(
            """
            SELECT 1 FROM profiles
            WHERE user_id = ? AND profile_type = 'admin' AND status = 'active'
            LIMIT 1
            """,
            (user_id,),
        ).fetchone()
        return row is not None

    def _is_workshop_member(self, user_id: str, org_id: str | None) -> bool:
        if not org_id:
            return False
        row = self.conn.execute(
            """
            SELECT 1 FROM memberships m
            JOIN organizations o ON o.id = m.organization_id
            WHERE m.user_id = ? AND m.organization_id = ?
              AND m.status = 'active' AND o.org_type = 'workshop'
            LIMIT 1
            """,
            (user_id, org_id),
        ).fetchone()
        return row is not None

    def _row_to_identity_audit(self, r: tuple[Any, ...]) -> IdentityAuditRead:
        mismatch = None
        if r[5]:
            try:
                parsed = json.loads(str(r[5]))
                if isinstance(parsed, dict):
                    mismatch = parsed
            except (ValueError, TypeError):
                mismatch = None
        return IdentityAuditRead(
            id=str(r[0]),
            provisionalVehicleId=str(r[1]) if r[1] is not None else None,
            canonicalVehicleId=str(r[2]),
            draftId=str(r[3]) if r[3] is not None else None,
            resolutionAction=str(r[4]),
            mismatch=mismatch,
            reviewStatus=str(r[6]),
            createdAt=str(r[7]),
        )

    def _row_to_dispute(self, r: tuple[Any, ...]) -> DisputeRead:
        return DisputeRead(
            id=str(r[0]),
            vehicleId=str(r[1]),
            targetType=str(r[2]),
            targetId=str(r[3]),
            reason=str(r[4]),
            evidenceNotes=str(r[5]) if r[5] is not None else None,
            status=str(r[6]),
            resolutionNotes=str(r[7]) if r[7] is not None else None,
            supersedingEventId=str(r[8]) if r[8] is not None else None,
            createdAt=str(r[9]),
            resolvedAt=str(r[10]) if r[10] is not None else None,
        )

    def get_eligibility(self, vehicle_id: str) -> AutoPassportEligibilityRead:
        row = self.conn.execute("SELECT id FROM vehicles WHERE id = ?", (vehicle_id,)).fetchone()
        if row is None:
            raise ResourceNotFoundError("Veículo não encontrado.")
        res = evaluate_autoreport_eligibility(self.conn, vehicle_id)
        return AutoPassportEligibilityRead.model_validate(res.to_dict())

    def get_admin_overview(self, admin_user_id: str) -> AdminAutoPassportOverviewRead:
        IdentityRepository(self.conn)._require_admin(admin_user_id)
        audit_rows = self.conn.execute(
            """
            SELECT id, provisional_vehicle_id, canonical_vehicle_id, draft_id,
                   resolution_action, mismatch_json, review_status, created_at
            FROM vehicle_identity_audit
            WHERE review_status = 'pending_review'
            ORDER BY created_at DESC
            LIMIT 100
            """
        ).fetchall()
        dispute_rows = self.conn.execute(
            """
            SELECT id, vehicle_id, target_type, target_id, reason, evidence_notes,
                   status, resolution_notes, superseding_event_id, created_at, resolved_at
            FROM vehicle_data_disputes
            WHERE status IN ('open', 'under_review')
            ORDER BY created_at DESC
            LIMIT 100
            """
        ).fetchall()
        odo_rows = self.conn.execute(
            """
            SELECT id, vehicle_id, reading_km, raw_value, original_unit,
                   source_label, recorded_at, review_note
            FROM odometer_records
            WHERE rollback_review_flagged = 1
            ORDER BY recorded_at DESC
            LIMIT 100
            """
        ).fetchall()
        def _scalar_count(sql: str) -> int:
            try:
                row = self.conn.execute(sql).fetchone()
                return int(row[0] or 0) if row is not None else 0
            except Exception:
                return 0

        snap_cnt = _scalar_count("SELECT COUNT(*) FROM listing_snapshots")
        pass_cnt = _scalar_count("SELECT COUNT(*) FROM vehicle_commercial_passages")
        metrics = AutoPassportOperationalMetricsRead(
            totalDraftsCount=_scalar_count("SELECT COUNT(*) FROM listing_drafts"),
            draftsWithVinCount=_scalar_count(
                "SELECT COUNT(*) FROM listing_drafts WHERE vehicle_id IS NOT NULL"
            ),
            publishedListingsCount=_scalar_count(
                "SELECT COUNT(*) FROM listings WHERE status = 'published'"
            ),
            totalVehiclesCount=_scalar_count("SELECT COUNT(*) FROM vehicles"),
            totalPhotoHistoryCount=_scalar_count(
                "SELECT COUNT(*) FROM vehicle_photo_history WHERE status = 'active'"
            ),
            totalDamageRecordsCount=_scalar_count("SELECT COUNT(*) FROM vehicle_damage_records"),
            totalMaintenanceDocumentsCount=_scalar_count(
                "SELECT COUNT(*) FROM vehicle_documents WHERE status = 'active'"
            ),
            totalInspectionsCount=_scalar_count(
                "SELECT COUNT(*) FROM vehicle_inspections WHERE status = 'active'"
            ),
            totalReportsGeneratedCount=_scalar_count("SELECT COUNT(*) FROM vehicle_reports"),
            sponsoredReportsCount=_scalar_count(
                "SELECT COUNT(*) FROM vehicle_reports WHERE sponsored_by_listing_id IS NOT NULL"
            ),
            totalAvailabilityChecksCount=_scalar_count(
                "SELECT COUNT(*) FROM report_access_logs WHERE action = 'availability_check'"
            ),
            totalAcquisitionsEvaluatedCount=_scalar_count(
                "SELECT COUNT(*) FROM acquisition_evaluations"
            ),
        )
        return AdminAutoPassportOverviewRead(
            pendingIdentityAuditsCount=len(audit_rows),
            openDisputesCount=len(dispute_rows),
            flaggedOdometersCount=len(odo_rows),
            totalSnapshotsCount=snap_cnt,
            totalPassagesCount=pass_cnt,
            pendingIdentityAudits=[self._row_to_identity_audit(tuple(r)) for r in audit_rows],
            openDisputes=[self._row_to_dispute(tuple(r)) for r in dispute_rows],
            flaggedOdometerRecords=[
                FlaggedOdometerRead(
                    id=str(r[0]),
                    vehicleId=str(r[1]),
                    readingKm=int(r[2]),
                    rawValue=int(r[3]) if r[3] is not None else None,
                    originalUnit=str(r[4] or "km"),
                    sourceLabel=str(r[5]),
                    recordedAt=str(r[6]),
                    reviewNote=str(r[7]) if r[7] is not None else None,
                )
                for r in odo_rows
            ],
            metrics=metrics,
        )

    def admin_lookup_vehicle(
        self, admin_user_id: str, payload: AdminVehicleLookupRequest
    ) -> AdminVehicleTimelineRead:
        IdentityRepository(self.conn)._require_admin(admin_user_id)
        query = payload.query.strip()
        vehicle_id: str | None = None

        # 1. Tenta busca direta por vehicle_id
        direct_row = self.conn.execute(
            "SELECT id FROM vehicles WHERE id = ? LIMIT 1",
            (query,),
        ).fetchone()
        if direct_row is not None:
            vehicle_id = str(direct_row[0])
        else:
            # 2. Tenta resolução por VIN/Chassi via HMAC + SHA-256 legado (sem logar VIN bruto!)
            candidate_types = (
                [payload.identifier_type]
                if payload.identifier_type
                else ["vin_iso17", "chassis_jdm", "chassis_non_standard"]
            )
            for id_type in candidate_types:
                try:
                    val = validate_and_mask_identifier(query, id_type)
                except IdentifierValidationError:
                    continue
                found = self.conn.execute(
                    """
                    SELECT vehicle_id FROM vehicle_identifiers
                    WHERE identifier_type = ? AND (hmac_digest = ? OR normalized_hash = ?)
                    LIMIT 1
                    """,
                    (val.identifier_type, val.hmac_digest, val.normalized_hash),
                ).fetchone()
                if found is not None:
                    vehicle_id = str(found[0])
                    break

        if vehicle_id is None:
            raise ResourceNotFoundError("Veículo não encontrado para o identificador informado.")

        IdentityRepository(self.conn).record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=None,
            action="autopassport.admin_lookup",
            resource_type="vehicle",
            resource_id=vehicle_id,
            metadata={"lookupMode": "direct_id" if direct_row is not None else "protected_vin"},
        )

        vrow = self.conn.execute(
            """
            SELECT v.id, v.configuration_id, v.manufacture_year, v.model_year,
                   v.origin_market_code, v.sale_country_code, v.exterior_color,
                   v.interior_color, v.current_odometer_km, v.odometer_unit, v.status,
                   vi.masked_value, vi.identifier_type, mk.name, vm.name, trm.name
            FROM vehicles v
            LEFT JOIN vehicle_identifiers vi ON vi.vehicle_id = v.id
            LEFT JOIN vehicle_configurations vc ON vc.id = v.configuration_id
            LEFT JOIN trims trm ON trm.id = vc.trim_id
            LEFT JOIN model_years my ON my.id = trm.model_year_id
            LEFT JOIN generations gen ON gen.id = my.generation_id
            LEFT JOIN vehicle_models vm ON vm.id = gen.model_id
            LEFT JOIN makes mk ON mk.id = vm.make_id
            WHERE v.id = ?
            """,
            (vehicle_id,),
        ).fetchone()
        if vrow is None:
            raise ResourceNotFoundError("Veículo não encontrado.")

        vehicle_summary = {
            "id": str(vrow[0]),
            "configurationId": str(vrow[1]) if vrow[1] is not None else None,
            "configurationSummary": f"{vrow[13]} {vrow[14]} · {vrow[15]}" if vrow[13] else None,
            "manufactureYear": int(vrow[2]),
            "modelYear": int(vrow[3]),
            "originMarketCode": str(vrow[4]),
            "saleCountryCode": str(vrow[5]),
            "exteriorColor": str(vrow[6]) if vrow[6] is not None else None,
            "interiorColor": str(vrow[7]) if vrow[7] is not None else None,
            "currentOdometerKm": int(vrow[8]) if vrow[8] is not None else None,
            "odometerUnit": str(vrow[9] or "km"),
            "status": str(vrow[10]),
            "maskedIdentifier": str(vrow[11] or "VIN/chassi pendente"),
            "identifierType": str(vrow[12]) if vrow[12] is not None else None,
        }

        eligibility = self.get_eligibility(vehicle_id)

        snaps = [
            {
                "id": str(r[0]),
                "listingId": str(r[1]),
                "version": int(r[2]),
                "triggerEvent": str(r[3]),
                "status": str(r[4]),
                "amountMinor": int(r[5]),
                "currencyCode": str(r[6]),
                "city": str(r[7]),
                "countryCode": str(r[8]),
                "odometerKm": int(r[9]) if r[9] is not None else None,
                "effectiveAt": str(r[10]),
            }
            for r in self.conn.execute(
                """
                SELECT id, listing_id, version, trigger_event, status,
                       amount_minor, currency_code, city, country_code,
                       odometer_km, effective_at
                FROM listing_snapshots
                WHERE vehicle_id = ?
                ORDER BY effective_at DESC, version DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        passages = [
            {
                "id": str(r[0]),
                "passageType": str(r[1]),
                "organizationId": str(r[2]) if r[2] is not None else None,
                "countryCode": str(r[3]),
                "regionGeneralized": str(r[4]) if r[4] is not None else None,
                "startedAt": str(r[5]),
                "endedAt": str(r[6]) if r[6] is not None else None,
                "endReason": str(r[7]) if r[7] is not None else None,
                "status": str(r[8]),
            }
            for r in self.conn.execute(
                """
                SELECT id, passage_type, organization_id, country_code,
                       region_generalized, started_at, ended_at, end_reason, status
                FROM vehicle_commercial_passages
                WHERE vehicle_id = ?
                ORDER BY started_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        odos = [
            {
                "id": str(r[0]),
                "readingKm": int(r[1]),
                "rawValue": int(r[2]) if r[2] is not None else None,
                "originalUnit": str(r[3] or "km"),
                "sourceLabel": str(r[4]),
                "evidenceLevel": str(r[5]),
                "rollbackReviewFlagged": bool(r[6]),
                "reviewNote": str(r[7]) if r[7] is not None else None,
                "recordedAt": str(r[8]),
            }
            for r in self.conn.execute(
                """
                SELECT id, reading_km, raw_value, original_unit, source_label,
                       evidence_level, rollback_review_flagged, review_note, recorded_at
                FROM odometer_records
                WHERE vehicle_id = ?
                ORDER BY recorded_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        photos = [
            {
                "id": str(r[0]),
                "mediaVersionId": str(r[1]),
                "captureStepCode": str(r[2]),
                "capturedAt": str(r[3]),
                "plateAnonymized": bool(r[4]),
                "isVirtualEnvironment": bool(r[5]),
                "redactionStatus": str(r[6]),
            }
            for r in self.conn.execute(
                """
                SELECT id, media_version_id, capture_step_code, captured_at,
                       plate_anonymized, is_virtual_environment, redaction_status
                FROM vehicle_photo_history
                WHERE vehicle_id = ?
                ORDER BY captured_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        damages = [
            {
                "id": str(r[0]),
                "componentZone": str(r[1]),
                "damageType": str(r[2]),
                "severity": str(r[3]),
                "status": str(r[4]),
                "notes": str(r[5]) if r[5] is not None else None,
                "observedAt": str(r[6]),
                "damageGroupId": str(r[7]) if r[7] is not None else None,
                "isRepaired": bool(r[8]) if r[8] is not None else False,
                "beforePhotoHistoryId": str(r[9]) if r[9] is not None else None,
                "afterPhotoHistoryId": str(r[10]) if r[10] is not None else None,
            }
            for r in self.conn.execute(
                """
                SELECT id, component_zone, damage_type, severity, status, notes, observed_at,
                       damage_group_id, is_repaired, before_photo_history_id, after_photo_history_id
                FROM vehicle_damage_records
                WHERE vehicle_id = ?
                ORDER BY observed_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        insp_rows = self.conn.execute(
            """
            SELECT id, vehicle_id, inspection_type, country_code, odometer_km,
                   summary, evidence_level, performed_at, status
            FROM vehicle_inspections
            WHERE vehicle_id = ?
            ORDER BY performed_at DESC
            """,
            (vehicle_id,),
        ).fetchall()
        inspections: list[InspectionRead] = []
        for ir in insp_rows:
            meas_rows = self.conn.execute(
                """
                SELECT id, component_key, metric_type, measured_value, unit,
                       method, equipment, notes
                FROM vehicle_inspection_measurements
                WHERE inspection_id = ?
                ORDER BY created_at ASC
                """,
                (str(ir[0]),),
            ).fetchall()
            inspections.append(
                InspectionRead(
                    id=str(ir[0]),
                    vehicleId=str(ir[1]),
                    inspectionType=str(ir[2]),
                    countryCode=str(ir[3]),
                    odometerKm=int(ir[4]) if ir[4] is not None else None,
                    summary=str(ir[5]),
                    evidenceLevel=str(ir[6]),
                    performedAt=str(ir[7]),
                    status=str(ir[8]),
                    measurements=[
                        InspectionMeasurementRead(
                            id=str(m[0]),
                            componentKey=str(m[1]),
                            metricType=str(m[2]),
                            measuredValue=str(m[3]),
                            unit=str(m[4]),
                            method=str(m[5]) if m[5] is not None else None,
                            equipment=str(m[6]) if m[6] is not None else None,
                            notes=str(m[7]) if m[7] is not None else None,
                        )
                        for m in meas_rows
                    ],
                )
            )
        events = [
            {
                "id": str(r[0]),
                "eventType": str(r[1]),
                "evidenceLevel": str(r[2]),
                "title": str(r[3]),
                "summary": str(r[4]),
                "status": str(r[5] or "active"),
                "supersedesEventId": str(r[6]) if r[6] is not None else None,
                "occurredAt": str(r[7]),
            }
            for r in self.conn.execute(
                """
                SELECT id, event_type, evidence_level, title, summary,
                       status, supersedes_event_id, occurred_at
                FROM vehicle_history_events
                WHERE vehicle_id = ?
                ORDER BY occurred_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        audits = [
            self._row_to_identity_audit(tuple(r))
            for r in self.conn.execute(
                """
                SELECT id, provisional_vehicle_id, canonical_vehicle_id, draft_id,
                       resolution_action, mismatch_json, review_status, created_at
                FROM vehicle_identity_audit
                WHERE canonical_vehicle_id = ?
                ORDER BY created_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        disputes = [
            self._row_to_dispute(tuple(r))
            for r in self.conn.execute(
                """
                SELECT id, vehicle_id, target_type, target_id, reason, evidence_notes,
                       status, resolution_notes, superseding_event_id, created_at, resolved_at
                FROM vehicle_data_disputes
                WHERE vehicle_id = ?
                ORDER BY created_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]
        documents = [
            {
                "id": str(r[0]),
                "draftId": str(r[1]) if r[1] is not None else None,
                "listingId": str(r[2]) if r[2] is not None else None,
                "documentCategory": str(r[3]),
                "originalFilename": str(r[4]),
                "mimeType": str(r[5]),
                "byteSize": int(r[6]),
                "sha256Hash": str(r[7]),
                "storageBackend": str(r[8]),
                "notes": str(r[9]) if r[9] is not None else None,
                "evidenceLevel": str(r[10]),
                "contentUrl": f"/api/v1/autostudio/documents/{r[0]}/content",
                "createdAt": str(r[11]),
            }
            for r in self.conn.execute(
                """
                SELECT id, draft_id, listing_id, document_category, original_filename,
                       mime_type, byte_size, sha256_hash, storage_backend, notes,
                       evidence_level, created_at
                FROM vehicle_documents
                WHERE vehicle_id = ? AND status = 'active'
                ORDER BY created_at DESC
                """,
                (vehicle_id,),
            ).fetchall()
        ]

        return AdminVehicleTimelineRead(
            vehicle=vehicle_summary,
            eligibility=eligibility,
            snapshots=snaps,
            passages=passages,
            odometerRecords=odos,
            photoHistory=photos,
            damageRecords=damages,
            inspections=inspections,
            historyEvents=events,
            identityAudits=audits,
            disputes=disputes,
            documents=documents,
        )

    def review_identity_audit(
        self, admin_user_id: str, audit_id: str, payload: IdentityAuditReviewRequest
    ) -> IdentityAuditRead:
        IdentityRepository(self.conn)._require_admin(admin_user_id)
        existing = self.conn.execute(
            "SELECT id, canonical_vehicle_id FROM vehicle_identity_audit WHERE id = ?",
            (audit_id,),
        ).fetchone()
        if existing is None:
            raise ResourceNotFoundError("Registro de auditoria de identidade não encontrado.")

        def _upd() -> None:
            self.conn.execute(
                "UPDATE vehicle_identity_audit SET review_status = ? WHERE id = ?",
                (payload.decision, audit_id),
            )
            self.conn.commit()

        run_with_lock_retry(_upd)
        IdentityRepository(self.conn).record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=None,
            action="autopassport.identity_audit_reviewed",
            resource_type="vehicle_identity_audit",
            resource_id=audit_id,
            metadata={"decision": payload.decision, "hasNotes": bool(payload.notes)},
        )
        row = self.conn.execute(
            """
            SELECT id, provisional_vehicle_id, canonical_vehicle_id, draft_id,
                   resolution_action, mismatch_json, review_status, created_at
            FROM vehicle_identity_audit WHERE id = ?
            """,
            (audit_id,),
        ).fetchone()
        return self._row_to_identity_audit(tuple(row))

    def create_dispute(self, user_id: str, payload: DisputeCreateRequest) -> DisputeRead:
        veh = self.conn.execute(
            "SELECT id FROM vehicles WHERE id = ?", (payload.vehicle_id,)
        ).fetchone()
        if veh is None:
            raise ResourceNotFoundError("Veículo não encontrado.")
        dispute_id = str(uuid4())
        now = _utc_now()

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO vehicle_data_disputes (
                    id, vehicle_id, target_type, target_id, claimant_user_id,
                    reason, evidence_notes, status, reviewer_user_id,
                    resolution_notes, superseding_event_id, created_at, resolved_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', NULL, NULL, NULL, ?, NULL)
                """,
                (
                    dispute_id,
                    payload.vehicle_id,
                    payload.target_type,
                    payload.target_id,
                    user_id,
                    payload.reason.strip(),
                    payload.evidence_notes.strip() if payload.evidence_notes else None,
                    now,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_ins)
        row = self.conn.execute(
            """
            SELECT id, vehicle_id, target_type, target_id, reason, evidence_notes,
                   status, resolution_notes, superseding_event_id, created_at, resolved_at
            FROM vehicle_data_disputes WHERE id = ?
            """,
            (dispute_id,),
        ).fetchone()
        return self._row_to_dispute(tuple(row))

    def resolve_dispute(
        self, admin_user_id: str, dispute_id: str, payload: DisputeResolveRequest
    ) -> DisputeRead:
        IdentityRepository(self.conn)._require_admin(admin_user_id)
        drow = self.conn.execute(
            """
            SELECT id, vehicle_id, target_type, target_id, status
            FROM vehicle_data_disputes WHERE id = ?
            """,
            (dispute_id,),
        ).fetchone()
        if drow is None:
            raise ResourceNotFoundError("Contestação não encontrada.")
        if str(drow[4]) in ("approved_corrected", "rejected"):
            raise BusinessRuleError("Esta contestação já foi finalizada.")

        vehicle_id = str(drow[1])
        target_type = str(drow[2])
        target_id = str(drow[3])
        now = _utc_now()
        superseding_event_id: str | None = None

        def _resolve() -> None:
            nonlocal superseding_event_id
            if payload.decision == "approved_corrected":
                superseding_event_id = str(uuid4())
                if target_type == "history_event":
                    self.conn.execute(
                        "UPDATE vehicle_history_events SET status = 'superseded' WHERE id = ?",
                        (target_id,),
                    )
                elif target_type == "odometer_record":
                    self.conn.execute(
                        """
                        UPDATE odometer_records
                        SET rollback_review_flagged = 0, review_note = ?
                        WHERE id = ?
                        """,
                        (
                            f"Corrigido via contestação: {payload.resolution_notes.strip()}",
                            target_id,
                        ),
                    )
                    if payload.corrected_odometer_km is not None:
                        self.conn.execute(
                            """
                            INSERT INTO odometer_records (
                                id, vehicle_id, recorded_by_user_id, reading_km,
                                raw_value, original_unit, recorded_at, evidence_level,
                                source_label, source_id, rollback_review_flagged,
                                review_note, created_at
                            ) VALUES (
                                ?, ?, ?, ?, ?, 'km', ?, 'inspected',
                                'admin_correction', ?, 0, ?, ?
                            )
                            """,
                            (
                                str(uuid4()),
                                vehicle_id,
                                admin_user_id,
                                payload.corrected_odometer_km,
                                payload.corrected_odometer_km,
                                now,
                                dispute_id,
                                payload.resolution_notes.strip(),
                                now,
                            ),
                        )
                elif target_type == "damage_record":
                    self.conn.execute(
                        "UPDATE vehicle_damage_records SET status = 'disputed' WHERE id = ?",
                        (target_id,),
                    )
                self.conn.execute(
                    """
                    INSERT INTO vehicle_history_events (
                        id, vehicle_id, actor_user_id, event_type, evidence_level,
                        title, summary, occurred_at, source_type, source_id,
                        organization_id, country_code, status, supersedes_event_id,
                        metadata_json, created_at
                    ) VALUES (
                        ?, ?, ?, 'record_corrected', 'inspected', ?, ?, ?,
                        'dispute', ?, NULL, NULL, 'active', ?, ?, ?
                    )
                    """,
                    (
                        superseding_event_id,
                        vehicle_id,
                        admin_user_id,
                        "Correção auditada de histórico",
                        payload.resolution_notes.strip(),
                        now,
                        dispute_id,
                        target_id if target_type == "history_event" else None,
                        json.dumps({"targetType": target_type, "targetId": target_id}),
                        now,
                    ),
                )

            self.conn.execute(
                """
                UPDATE vehicle_data_disputes
                SET status = ?, reviewer_user_id = ?, resolution_notes = ?,
                    superseding_event_id = ?, resolved_at = ?
                WHERE id = ?
                """,
                (
                    payload.decision,
                    admin_user_id,
                    payload.resolution_notes.strip(),
                    superseding_event_id,
                    now,
                    dispute_id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_resolve)
        IdentityRepository(self.conn).record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=None,
            action="autopassport.dispute_resolved",
            resource_type="vehicle_data_dispute",
            resource_id=dispute_id,
            metadata={"decision": payload.decision, "targetType": target_type},
        )
        row = self.conn.execute(
            """
            SELECT id, vehicle_id, target_type, target_id, reason, evidence_notes,
                   status, resolution_notes, superseding_event_id, created_at, resolved_at
            FROM vehicle_data_disputes WHERE id = ?
            """,
            (dispute_id,),
        ).fetchone()
        return self._row_to_dispute(tuple(row))

    def record_inspection(
        self, user_id: str, payload: InspectionCreateRequest
    ) -> InspectionRead:
        is_admin = self._is_admin(user_id)
        is_workshop = self._is_workshop_member(user_id, payload.organization_id)
        if not is_admin and not is_workshop:
            raise PermissionDeniedError(
                "Apenas oficinas parceiras ou administradores podem registrar inspeções."
            )
        veh = self.conn.execute(
            "SELECT id FROM vehicles WHERE id = ?", (payload.vehicle_id,)
        ).fetchone()
        if veh is None:
            raise ResourceNotFoundError("Veículo não encontrado.")

        now = _utc_now()
        performed_at = payload.performed_at or now
        inspection_id = str(uuid4())
        event_id = str(uuid4())
        evidence_level = "inspected" if is_admin else "partner_verified"
        meas_reads: list[InspectionMeasurementRead] = []

        def _ins() -> None:
            self.conn.execute(
                """
                INSERT INTO vehicle_history_events (
                    id, vehicle_id, actor_user_id, event_type, evidence_level,
                    title, summary, occurred_at, source_type, source_id,
                    organization_id, country_code, status, supersedes_event_id,
                    metadata_json, created_at
                ) VALUES (
                    ?, ?, ?, 'inspection_recorded', ?, ?, ?, ?,
                    'inspection', ?, ?, ?, 'active', NULL, ?, ?
                )
                """,
                (
                    event_id,
                    payload.vehicle_id,
                    user_id,
                    evidence_level,
                    f"Inspeção técnica ({payload.inspection_type})",
                    payload.summary.strip(),
                    performed_at,
                    inspection_id,
                    payload.organization_id,
                    payload.country_code,
                    json.dumps({"measurementsCount": len(payload.measurements)}),
                    now,
                ),
            )
            self.conn.execute(
                """
                INSERT INTO vehicle_inspections (
                    id, vehicle_id, event_id, inspector_user_id, organization_id,
                    inspection_type, country_code, odometer_km, summary,
                    evidence_level, performed_at, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
                """,
                (
                    inspection_id,
                    payload.vehicle_id,
                    event_id,
                    user_id,
                    payload.organization_id,
                    payload.inspection_type,
                    payload.country_code,
                    payload.odometer_km,
                    payload.summary.strip(),
                    evidence_level,
                    performed_at,
                    now,
                ),
            )
            for m in payload.measurements:
                mid = str(uuid4())
                self.conn.execute(
                    """
                    INSERT INTO vehicle_inspection_measurements (
                        id, inspection_id, vehicle_id, component_key, metric_type,
                        measured_value, unit, method, equipment, notes, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        mid,
                        inspection_id,
                        payload.vehicle_id,
                        m.component_key,
                        m.metric_type,
                        m.measured_value,
                        m.unit,
                        m.method,
                        m.equipment,
                        m.notes,
                        now,
                    ),
                )
                meas_reads.append(
                    InspectionMeasurementRead(
                        id=mid,
                        componentKey=m.component_key,
                        metricType=m.metric_type,
                        measuredValue=m.measured_value,
                        unit=m.unit,
                        method=m.method,
                        equipment=m.equipment,
                        notes=m.notes,
                    )
                )
            if payload.odometer_km is not None:
                self.conn.execute(
                    """
                    INSERT INTO odometer_records (
                        id, vehicle_id, recorded_by_user_id, reading_km,
                        raw_value, original_unit, recorded_at, evidence_level,
                        source_label, source_id, rollback_review_flagged,
                        review_note, created_at
                    ) VALUES (?, ?, ?, ?, ?, 'km', ?, ?, 'inspection', ?, 0, NULL, ?)
                    """,
                    (
                        str(uuid4()),
                        payload.vehicle_id,
                        user_id,
                        payload.odometer_km,
                        payload.odometer_km,
                        performed_at,
                        evidence_level,
                        inspection_id,
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_ins)
        return InspectionRead(
            id=inspection_id,
            vehicleId=payload.vehicle_id,
            inspectionType=payload.inspection_type,
            countryCode=payload.country_code,
            odometerKm=payload.odometer_km,
            summary=payload.summary.strip(),
            evidenceLevel=evidence_level,
            performedAt=performed_at,
            status="active",
            measurements=meas_reads,
        )
