"""Serviço de captura histórica passiva e backfill idempotente do AutoPassport (Fase 3)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


_DAMAGE_TYPE_TO_ZONE: dict[str, str] = {
    "interior": "interior",
    "wheel_tire": "wheel_tire",
    "glass_light": "glass_light",
    "scratch": "exterior_panel",
    "dent": "exterior_panel",
    "paint": "exterior_panel",
    "repaired_touchup": "exterior_panel",
    "other": "general",
}


class AutoPassportCaptureService:
    """Captura snapshots, passagens comerciais, fotos e avarias sem bloquear o vendedor."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _next_snapshot_version(self, listing_id: str) -> int:
        row = self.conn.execute(
            "SELECT COALESCE(MAX(version), 0) FROM listing_snapshots WHERE listing_id = ?",
            (listing_id,),
        ).fetchone()
        return int(row[0] or 0) + 1

    def capture_listing_published(
        self,
        *,
        listing_id: str,
        vehicle_id: str,
        owner_user_id: str,
        organization_id: str | None,
        seller_profile_type: str,
        amount_minor: int,
        currency_code: str,
        country_code: str,
        city: str,
        region_label: str,
        odometer_km: int | None,
        odometer_unit: str = "km",
        front_tires_condition: str | None = None,
        rear_tires_condition: str | None = None,
        no_damages_declared: bool = False,
        consent_record_id: str | None = None,
        history_event_id: str | None = None,
        effective_at: str | None = None,
        trigger_event: str = "published",
        commit: bool = False,
    ) -> dict[str, int]:
        """Materializa snapshot v1, passagem comercial, fotos públicas e avarias do anúncio."""
        now = effective_at or _utc_now()
        counts = {"snapshots": 0, "passages": 0, "photos": 0, "damages": 0}

        # Idempotência: se já existe snapshot v1 para este anúncio, não duplica
        existing_snap = self.conn.execute(
            "SELECT id FROM listing_snapshots WHERE listing_id = ? AND version = 1 LIMIT 1",
            (listing_id,),
        ).fetchone()
        if existing_snap is None:
            payload = {
                "listingId": listing_id,
                "vehicleId": vehicle_id,
                "triggerEvent": trigger_event,
                "amountMinor": amount_minor,
                "currencyCode": currency_code,
                "countryCode": country_code,
                "city": city,
                "regionLabel": region_label,
                "odometerKm": odometer_km,
                "odometerUnit": odometer_unit,
                "frontTiresCondition": front_tires_condition,
                "rearTiresCondition": rear_tires_condition,
                "noDamagesDeclared": bool(no_damages_declared),
                "sellerProfileType": seller_profile_type,
            }
            self.conn.execute(
                """
                INSERT INTO listing_snapshots (
                    id, listing_id, vehicle_id, version, trigger_event, status,
                    amount_minor, currency_code, country_code, city, region_label,
                    odometer_km, odometer_unit, front_tires_condition, rear_tires_condition,
                    no_damages_declared, seller_profile_type, organization_id,
                    consent_record_id, payload_json, effective_at, created_at
                ) VALUES (
                    ?, ?, ?, 1, ?, 'published', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                )
                """,
                (
                    str(uuid4()),
                    listing_id,
                    vehicle_id,
                    trigger_event,
                    amount_minor,
                    currency_code,
                    country_code,
                    city,
                    region_label,
                    odometer_km,
                    odometer_unit,
                    front_tires_condition,
                    rear_tires_condition,
                    1 if no_damages_declared else 0,
                    seller_profile_type,
                    organization_id,
                    consent_record_id,
                    json.dumps(payload, ensure_ascii=False),
                    now,
                    now,
                ),
            )
            counts["snapshots"] += 1

        # Passagem comercial: agrupa múltiplos vendedores da mesma organização (dealer)
        passage_type = (
            "dealer_inventory"
            if seller_profile_type == "dealer"
            else ("pro_listing" if seller_profile_type == "independent_pro" else "private_listing")
        )
        existing_passage = None
        if organization_id:
            existing_passage = self.conn.execute(
                """
                SELECT id FROM vehicle_commercial_passages
                WHERE vehicle_id = ? AND organization_id = ? AND status = 'active'
                LIMIT 1
                """,
                (vehicle_id, organization_id),
            ).fetchone()
        else:
            existing_passage = self.conn.execute(
                """
                SELECT id FROM vehicle_commercial_passages
                WHERE vehicle_id = ? AND listing_id = ?
                LIMIT 1
                """,
                (vehicle_id, listing_id),
            ).fetchone()

        if existing_passage is None:
            self.conn.execute(
                """
                INSERT INTO vehicle_commercial_passages (
                    id, vehicle_id, passage_type, actor_account_ref, organization_id,
                    listing_id, country_code, region_generalized, started_at, ended_at,
                    end_reason, start_odometer_km, end_odometer_km, evidence_level,
                    status, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, 'commercial', 'active', ?, ?
                )
                """,
                (
                    str(uuid4()),
                    vehicle_id,
                    passage_type,
                    organization_id or owner_user_id,
                    organization_id,
                    listing_id,
                    country_code,
                    city,
                    now,
                    odometer_km,
                    now,
                    now,
                ),
            )
            counts["passages"] += 1

        # Fotos públicas anonimizadas (NUNCA inclui original_private!)
        media_rows = self.conn.execute(
            """
            SELECT lm.media_version_id, lm.is_virtual_environment, lm.plate_anonymized,
                   ma.capture_step_code, ma.sha256_hash, ma.damage_type, ma.damage_notes,
                   ma.damage_markers_json, ma.damage_repaired, ma.damage_photo_stage,
                   ma.damage_group_id
            FROM listing_media lm
            JOIN media_versions mv ON mv.id = lm.media_version_id
            JOIN media_assets ma ON ma.id = mv.media_asset_id
            WHERE lm.listing_id = ?
              AND mv.version_kind != 'original_private'
              AND mv.storage_scope = 'public_approved'
            ORDER BY lm.sort_order ASC
            """,
            (listing_id,),
        ).fetchall()

        damage_groups: dict[str, list[dict[str, Any]]] = {}
        damage_group_order: list[str] = []

        for mr in media_rows:
            ver_id = str(mr[0])
            step_code = str(mr[3])
            sha256_val = str(mr[4] or "")
            existing_ph = self.conn.execute(
                """
                SELECT id FROM vehicle_photo_history
                WHERE vehicle_id = ? AND listing_id = ? AND media_version_id = ?
                LIMIT 1
                """,
                (vehicle_id, listing_id, ver_id),
            ).fetchone()
            photo_hist_id: str
            if existing_ph is not None:
                photo_hist_id = str(existing_ph[0])
            else:
                photo_hist_id = str(uuid4())
                self.conn.execute(
                    """
                    INSERT INTO vehicle_photo_history (
                        id, vehicle_id, listing_id, event_id, media_version_id,
                        capture_step_code, captured_at, sha256_hash, plate_anonymized,
                        is_virtual_environment, consent_record_id, authorization_scope,
                        redaction_status, status, created_at
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        'anonymized_history_autoreport', 'verified', 'active', ?
                    )
                    """,
                    (
                        photo_hist_id,
                        vehicle_id,
                        listing_id,
                        history_event_id,
                        ver_id,
                        step_code,
                        now,
                        sha256_val,
                        1 if mr[2] else 0,
                        1 if mr[1] else 0,
                        consent_record_id,
                        now,
                    ),
                )
                counts["photos"] += 1

            # Agrupa fotos de avaria por damage_group_id para consolidar antes/depois
            if step_code == "damages" or mr[5]:
                raw_group_id = str(mr[10]).strip() if len(mr) > 10 and mr[10] else ""
                group_key = raw_group_id or f"legacy:{photo_hist_id}"
                if group_key not in damage_groups:
                    damage_groups[group_key] = []
                    damage_group_order.append(group_key)
                damage_groups[group_key].append(
                    {
                        "photo_hist_id": photo_hist_id,
                        "damage_type": str(mr[5] or "other"),
                        "damage_notes": str(mr[6]) if mr[6] is not None else None,
                        "damage_markers_json": str(mr[7]) if mr[7] is not None else None,
                        "damage_repaired": (
                            bool(mr[8]) if len(mr) > 8 and mr[8] is not None else False
                        ),
                        "damage_photo_stage": (
                            str(mr[9]) if len(mr) > 9 and mr[9] is not None else None
                        ),
                        "damage_group_id": raw_group_id or None,
                    }
                )

        # Registro consolidado de avarias/reparos (antes e depois) para AutoPassport/AutoReport
        for group_key in damage_group_order:
            items = damage_groups[group_key]
            explicit_group_id = items[0]["damage_group_id"]
            if explicit_group_id:
                existing_dmg = self.conn.execute(
                    """
                    SELECT 1 FROM vehicle_damage_records
                    WHERE vehicle_id = ? AND listing_id = ? AND damage_group_id = ?
                    LIMIT 1
                    """,
                    (vehicle_id, listing_id, explicit_group_id),
                ).fetchone()
            else:
                existing_dmg = self.conn.execute(
                    """
                    SELECT 1 FROM vehicle_damage_records
                    WHERE vehicle_id = ? AND listing_id = ? AND photo_history_id = ?
                    LIMIT 1
                    """,
                    (vehicle_id, listing_id, items[0]["photo_hist_id"]),
                ).fetchone()
            if existing_dmg is not None:
                continue

            is_repaired = any(
                item["damage_repaired"] or item["damage_type"] == "repaired_touchup"
                for item in items
            )
            before_item = next(
                (item for item in items if item["damage_photo_stage"] == "before"),
                None,
            )
            after_item = next(
                (item for item in items if item["damage_photo_stage"] == "after"),
                None,
            )
            if is_repaired:
                before_photo_id = before_item["photo_hist_id"] if before_item else None
                after_photo_id = after_item["photo_hist_id"] if after_item else None
                primary_photo_id = after_photo_id or before_photo_id or items[0]["photo_hist_id"]
                dmg_status = "historical_repair"
            else:
                before_photo_id = items[0]["photo_hist_id"]
                after_photo_id = None
                primary_photo_id = items[0]["photo_hist_id"]
                dmg_status = "current_damage"

            dmg_type = (
                before_item["damage_type"]
                if before_item
                else items[0]["damage_type"]
            )
            zone = _DAMAGE_TYPE_TO_ZONE.get(dmg_type, "general")
            notes = next((item["damage_notes"] for item in items if item["damage_notes"]), None)
            markers_json = next(
                (item["damage_markers_json"] for item in items if item["damage_markers_json"]),
                None,
            )

            self.conn.execute(
                """
                INSERT INTO vehicle_damage_records (
                    id, vehicle_id, listing_id, event_id, photo_history_id,
                    damage_group_id, is_repaired, before_photo_history_id,
                    after_photo_history_id, component_zone, damage_type,
                    severity, status, notes, markers_json, evidence_level,
                    observed_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'minor', ?, ?, ?, 'declared', ?, ?)
                """,
                (
                    str(uuid4()),
                    vehicle_id,
                    listing_id,
                    history_event_id,
                    primary_photo_id,
                    explicit_group_id,
                    1 if is_repaired else 0,
                    before_photo_id,
                    after_photo_id,
                    zone,
                    dmg_type,
                    dmg_status,
                    notes,
                    markers_json,
                    now,
                    now,
                ),
            )
            counts["damages"] += 1

        # Registra evento no AutoPassport se houver comprovantes/manuais anexados ao anúncio
        doc_count_row = self.conn.execute(
            """
            SELECT COUNT(*) FROM vehicle_documents
            WHERE listing_id = ? AND status = 'active'
            """,
            (listing_id,),
        ).fetchone()
        doc_count = int(doc_count_row[0] or 0) if doc_count_row else 0
        if doc_count > 0:
            existing_doc_evt = self.conn.execute(
                """
                SELECT 1 FROM vehicle_history_events
                WHERE vehicle_id = ? AND event_type = 'maintenance_document_attached'
                  AND source_id = ?
                LIMIT 1
                """,
                (vehicle_id, listing_id),
            ).fetchone()
            if existing_doc_evt is None:
                self.conn.execute(
                    """
                    INSERT INTO vehicle_history_events (
                        id, vehicle_id, actor_user_id, event_type, evidence_level,
                        title, summary, occurred_at, source_type, source_id,
                        organization_id, country_code, status, metadata_json, created_at
                    ) VALUES (
                        ?, ?, ?, 'maintenance_document_attached', 'declared_document',
                        ?, ?, ?, 'listing', ?, ?, ?, 'active', ?, ?
                    )
                    """,
                    (
                        str(uuid4()),
                        vehicle_id,
                        owner_user_id,
                        f"{doc_count} comprovante(s)/manual(is) anexado(s)",
                        (
                            f"Vendedor anexou {doc_count} documento(s) de manutenção/manual "
                            "na publicação do anúncio."
                        ),
                        now,
                        listing_id,
                        organization_id,
                        country_code,
                        json.dumps({"documentCount": doc_count, "listingId": listing_id}),
                        now,
                    ),
                )

        if commit:
            self.conn.commit()
        return counts

    def capture_listing_price_changed(
        self,
        *,
        listing_id: str,
        new_amount_minor: int,
        currency_code: str,
        actor_user_id: str,
        commit: bool = False,
    ) -> None:
        row = self.conn.execute(
            """
            SELECT l.vehicle_id, l.status, l.country_code, l.city, l.region_label,
                   l.seller_profile_type, l.organization_id,
                   lc.front_tires_condition, lc.rear_tires_condition, lc.no_damages_declared
            FROM listings l
            LEFT JOIN listing_conditions lc ON lc.listing_id = l.id
            WHERE l.id = ?
            """,
            (listing_id,),
        ).fetchone()
        if row is None:
            return
        now = _utc_now()
        vehicle_id = str(row[0])
        version = self._next_snapshot_version(listing_id)
        payload = {
            "listingId": listing_id,
            "vehicleId": vehicle_id,
            "triggerEvent": "price_changed",
            "amountMinor": new_amount_minor,
            "currencyCode": currency_code,
            "status": str(row[1]),
        }
        self.conn.execute(
            """
            INSERT INTO listing_snapshots (
                id, listing_id, vehicle_id, version, trigger_event, status,
                amount_minor, currency_code, country_code, city, region_label,
                odometer_km, odometer_unit, front_tires_condition, rear_tires_condition,
                no_damages_declared, seller_profile_type, organization_id,
                consent_record_id, payload_json, effective_at, created_at
            ) VALUES (
                ?, ?, ?, ?, 'price_changed', ?, ?, ?, ?, ?, ?, NULL, 'km',
                ?, ?, ?, ?, ?, NULL, ?, ?, ?
            )
            """,
            (
                str(uuid4()),
                listing_id,
                vehicle_id,
                version,
                str(row[1]),
                new_amount_minor,
                currency_code,
                str(row[2]),
                str(row[3]),
                str(row[4]),
                str(row[7]) if row[7] is not None else None,
                str(row[8]) if row[8] is not None else None,
                1 if row[9] else 0,
                str(row[5]),
                str(row[6]) if row[6] is not None else None,
                json.dumps(payload, ensure_ascii=False),
                now,
                now,
            ),
        )
        self.conn.execute(
            """
            INSERT INTO vehicle_history_events (
                id, vehicle_id, actor_user_id, event_type, evidence_level,
                title, summary, occurred_at, source_type, source_id,
                organization_id, country_code, status, supersedes_event_id,
                metadata_json, created_at
            ) VALUES (
                ?, ?, ?, 'price_changed', 'commercial', ?, ?, ?, 'listing',
                ?, ?, ?, 'active', NULL, ?, ?
            )
            """,
            (
                str(uuid4()),
                vehicle_id,
                actor_user_id,
                "Alteração de preço anunciado",
                f"Preço anunciado atualizado ({currency_code}).",
                now,
                listing_id,
                str(row[6]) if row[6] is not None else None,
                str(row[2]),
                json.dumps(
                    {
                        "listingId": listing_id,
                        "amountMinor": new_amount_minor,
                        "currencyCode": currency_code,
                        "snapshotVersion": version,
                    }
                ),
                now,
            ),
        )
        if commit:
            self.conn.commit()

    def capture_listing_status_changed(
        self,
        *,
        listing_id: str,
        new_status: str,
        actor_user_id: str,
        commit: bool = False,
    ) -> None:
        row = self.conn.execute(
            """
            SELECT l.vehicle_id, l.country_code, l.city, l.region_label,
                   l.seller_profile_type, l.organization_id,
                   p.amount_minor, p.currency_code,
                   lc.front_tires_condition, lc.rear_tires_condition, lc.no_damages_declared
            FROM listings l
            LEFT JOIN listing_prices p ON p.listing_id = l.id AND p.is_current = 1
            LEFT JOIN listing_conditions lc ON lc.listing_id = l.id
            WHERE l.id = ?
            """,
            (listing_id,),
        ).fetchone()
        if row is None:
            return
        now = _utc_now()
        vehicle_id = str(row[0])
        version = self._next_snapshot_version(listing_id)
        amount_minor = int(row[6] or 0)
        currency_code = str(row[7] or "BRL")
        payload = {
            "listingId": listing_id,
            "vehicleId": vehicle_id,
            "triggerEvent": "status_changed",
            "status": new_status,
            "amountMinor": amount_minor,
            "currencyCode": currency_code,
        }
        self.conn.execute(
            """
            INSERT INTO listing_snapshots (
                id, listing_id, vehicle_id, version, trigger_event, status,
                amount_minor, currency_code, country_code, city, region_label,
                odometer_km, odometer_unit, front_tires_condition, rear_tires_condition,
                no_damages_declared, seller_profile_type, organization_id,
                consent_record_id, payload_json, effective_at, created_at
            ) VALUES (
                ?, ?, ?, ?, 'status_changed', ?, ?, ?, ?, ?, ?, NULL, 'km',
                ?, ?, ?, ?, ?, NULL, ?, ?, ?
            )
            """,
            (
                str(uuid4()),
                listing_id,
                vehicle_id,
                version,
                new_status,
                amount_minor,
                currency_code,
                str(row[1]),
                str(row[2]),
                str(row[3]),
                str(row[8]) if row[8] is not None else None,
                str(row[9]) if row[9] is not None else None,
                1 if row[10] else 0,
                str(row[4]),
                str(row[5]) if row[5] is not None else None,
                json.dumps(payload, ensure_ascii=False),
                now,
                now,
            ),
        )
        # Encerra passagem comercial sem tratar pausa/retirada/arquivamento como venda comprovada!
        if new_status in ("sold", "withdrawn", "paused", "archived", "expired", "closed"):
            end_reason = "declared_sold" if new_status == "sold" else new_status
            self.conn.execute(
                """
                UPDATE vehicle_commercial_passages
                SET ended_at = ?, end_reason = ?, status = 'closed', updated_at = ?
                WHERE listing_id = ? AND status = 'active'
                """,
                (now, end_reason, now, listing_id),
            )
        summary_map = {
            "sold": "Anúncio encerrado (venda declarada pelo vendedor).",
            "withdrawn": "Anúncio retirado pelo anunciante (não representa venda).",
            "paused": "Anúncio pausado (não representa venda).",
            "archived": "Anúncio arquivado (não representa venda).",
            "published": "Anúncio reativado.",
        }
        self.conn.execute(
            """
            INSERT INTO vehicle_history_events (
                id, vehicle_id, actor_user_id, event_type, evidence_level,
                title, summary, occurred_at, source_type, source_id,
                organization_id, country_code, status, supersedes_event_id,
                metadata_json, created_at
            ) VALUES (
                ?, ?, ?, 'listing_status_changed', 'declared', ?, ?, ?, 'listing',
                ?, ?, ?, 'active', NULL, ?, ?
            )
            """,
            (
                str(uuid4()),
                vehicle_id,
                actor_user_id,
                "Status do anúncio atualizado",
                summary_map.get(new_status, f"Status alterado para {new_status}."),
                now,
                listing_id,
                str(row[5]) if row[5] is not None else None,
                str(row[1]),
                json.dumps({"listingId": listing_id, "newStatus": new_status, "version": version}),
                now,
            ),
        )
        if commit:
            self.conn.commit()

    def backfill_legacy_listings(self) -> dict[str, int]:
        """Materializa snapshots/passagens/fotos/avarias legados de forma idempotente."""
        rows = self.conn.execute(
            """
            SELECT l.id, l.vehicle_id, l.owner_user_id, l.organization_id,
                   l.seller_profile_type, COALESCE(p.amount_minor, 0),
                   COALESCE(p.currency_code, 'BRL'), l.country_code, l.city,
                   l.region_label, v.current_odometer_km, COALESCE(v.odometer_unit, 'km'),
                   lc.front_tires_condition, lc.rear_tires_condition,
                   COALESCE(lc.no_damages_declared, 0), l.published_at,
                   (SELECT cr.id FROM consent_records cr WHERE cr.listing_id = l.id LIMIT 1)
            FROM listings l
            JOIN vehicles v ON v.id = l.vehicle_id
            LEFT JOIN listing_prices p ON p.listing_id = l.id AND p.is_current = 1
            LEFT JOIN listing_conditions lc ON lc.listing_id = l.id
            WHERE NOT EXISTS (
                SELECT 1 FROM listing_snapshots ls
                WHERE ls.listing_id = l.id AND ls.version = 1
            )
            ORDER BY l.published_at ASC
            """
        ).fetchall()

        totals = {"listingsProcessed": 0, "snapshots": 0, "passages": 0, "photos": 0, "damages": 0}

        def _run() -> None:
            for r in rows:
                res = self.capture_listing_published(
                    listing_id=str(r[0]),
                    vehicle_id=str(r[1]),
                    owner_user_id=str(r[2]),
                    organization_id=str(r[3]) if r[3] is not None else None,
                    seller_profile_type=str(r[4]),
                    amount_minor=int(r[5]),
                    currency_code=str(r[6]),
                    country_code=str(r[7]),
                    city=str(r[8]),
                    region_label=str(r[9]),
                    odometer_km=int(r[10]) if r[10] is not None else None,
                    odometer_unit=str(r[11]),
                    front_tires_condition=str(r[12]) if r[12] is not None else None,
                    rear_tires_condition=str(r[13]) if r[13] is not None else None,
                    no_damages_declared=bool(r[14]),
                    consent_record_id=str(r[16]) if r[16] is not None else None,
                    effective_at=str(r[15]),
                    trigger_event="legacy_backfill",
                    commit=False,
                )
                totals["listingsProcessed"] += 1
                totals["snapshots"] += res["snapshots"]
                totals["passages"] += res["passages"]
                totals["photos"] += res["photos"]
                totals["damages"] += res["damages"]
            self.conn.commit()

        run_with_lock_retry(_run)
        return totals
