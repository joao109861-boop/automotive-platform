"""Resolvedor transacional de identidade veicular (veículo provisório -> canônico via VIN/Chassi).

Regras principais:
- Rascunhos iniciados sem VIN usam um veículo oculto (`status='provisional_draft'`).
- Ao validar o VIN/Chassi na Etapa 4:
  * Lookup dual: HMAC-SHA-256 versionado com fallback em SHA-256 legado (upgrade in-place).
  * VIN inédito: promove o veículo provisório para `status='registered'`.
  * VIN existente: compara atributos estruturais (marca/modelo/anos) SEM expor dados de outros
    anunciantes. Em divergência não confirmada retorna `mismatch_detected`; confirmada ou sem
    divergência, reaponta draft e media_assets para o veículo canônico em transação única,
    preservando `merged_into_vehicle_id` no provisório e gravando `vehicle_identity_audit`.
  * Nunca bloqueia múltiplos anúncios simultâneos por VIN (D12) e nunca cria `ownership_links`.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.identity.repository import BusinessRuleError, ResourceNotFoundError
from app.modules.vehicle_master.normalization import (
    IdentifierValidationError,
    normalize_odometer_km,
    validate_and_mask_identifier,
    validate_and_mask_plate,
)


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


_STANDARD_MARKETS: dict[str, tuple[str, str, str]] = {
    "BR": ("Brasil", "LHD", "metric"),
    "PY": ("Paraguay", "LHD", "metric"),
    "JP": ("Japan", "RHD", "metric"),
    "US": ("United States", "LHD", "imperial"),
    "AR": ("Argentina", "LHD", "metric"),
    "EU": ("Europe", "LHD", "metric"),
}


@dataclass(frozen=True)
class ProvisionalVehicleInput:
    owner_user_id: str
    organization_id: str | None = None
    configuration_id: str | None = None
    manufacture_year: int = 2024
    model_year: int = 2024
    origin_market_code: str = "BR"
    sale_country_code: str = "BR"
    steering_position: str = "LHD"
    steering_conversion_status: str = "original"
    exterior_color: str | None = None
    interior_color: str | None = None
    current_odometer_km: int | None = None
    odometer_unit: str = "km"


class VehicleIdentityResolver:
    """Resolve e promove identidades veiculares de forma atômica e auditável."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def _load_sanitized_vehicle_snapshot(self, vehicle_id: str) -> dict[str, Any] | None:
        row = self.conn.execute(
            """
            SELECT v.id, v.configuration_id, v.manufacture_year, v.model_year,
                   v.origin_market_code, v.sale_country_code, v.exterior_color,
                   v.interior_color, v.status, v.current_odometer_km,
                   mk.name, vm.name, trm.name
            FROM vehicles v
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
        if row is None:
            return None
        cfg_summary = f"{row[10]} {row[11]} · {row[12]}" if row[10] else None
        return {
            "vehicleId": str(row[0]),
            "configurationId": str(row[1]) if row[1] is not None else None,
            "configurationSummary": cfg_summary,
            "manufactureYear": int(row[2]),
            "modelYear": int(row[3]),
            "originMarketCode": str(row[4]),
            "saleCountryCode": str(row[5]),
            "exteriorColor": str(row[6]) if row[6] is not None else None,
            "interiorColor": str(row[7]) if row[7] is not None else None,
            "status": str(row[8]),
            "currentOdometerKm": int(row[9]) if row[9] is not None else None,
        }

    def create_provisional_vehicle(
        self, spec: ProvisionalVehicleInput, *, commit: bool = True
    ) -> str:
        """Cria veículo provisório oculto para permitir rascunhos sem VIN (Decisão A2)."""
        if spec.model_year < spec.manufacture_year - 1:
            raise BusinessRuleError("O ano-modelo não pode ser anterior a ano de fabricação - 1.")

        if spec.configuration_id:
            cfg_row = self.conn.execute(
                "SELECT id FROM vehicle_configurations WHERE id = ?",
                (spec.configuration_id,),
            ).fetchone()
            if cfg_row is None:
                raise BusinessRuleError("Configuração de catálogo selecionada não existe.")

        mkt_row = self.conn.execute(
            "SELECT code FROM markets WHERE code = ?",
            (spec.origin_market_code,),
        ).fetchone()
        if mkt_row is None:
            std = _STANDARD_MARKETS.get(spec.origin_market_code.upper())
            if std is None:
                raise BusinessRuleError(f"Mercado {spec.origin_market_code} não está registrado.")
            self.conn.execute(
                """
                INSERT OR IGNORE INTO markets (code, name, default_steering, unit_system)
                VALUES (?, ?, ?, ?)
                """,
                (spec.origin_market_code.upper(), std[0], std[1], std[2]),
            )

        odo_km: int | None = None
        if spec.current_odometer_km is not None:
            odo_km = normalize_odometer_km(spec.current_odometer_km, spec.odometer_unit)

        vehicle_id = str(uuid4())
        now = _utc_now()
        self.conn.execute(
            """
            INSERT INTO vehicles (
                id, configuration_id, owner_user_id, organization_id,
                manufacture_year, model_year, origin_market_code, sale_country_code,
                steering_position, steering_conversion_status, exterior_color, interior_color,
                current_odometer_km, odometer_unit, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'provisional_draft', ?, ?)
            """,
            (
                vehicle_id,
                spec.configuration_id,
                spec.owner_user_id,
                spec.organization_id,
                spec.manufacture_year,
                spec.model_year,
                spec.origin_market_code,
                spec.sale_country_code,
                spec.steering_position,
                spec.steering_conversion_status,
                spec.exterior_color,
                spec.interior_color,
                odo_km,
                spec.odometer_unit,
                now,
                now,
            ),
        )
        if commit:
            self.conn.commit()
        return vehicle_id

    def _record_attribute_observations(
        self,
        *,
        vehicle_id: str,
        draft_id: str,
        plate_masked: str | None,
        plate_hmac: str | None,
        plate_key_version: int | None,
        exterior_color: str | None,
        interior_color: str | None,
        now: str,
    ) -> None:
        if plate_masked and plate_hmac:
            self.conn.execute(
                """
                INSERT INTO vehicle_attribute_observations (
                    id, vehicle_id, attribute_key, value_text, masked_value,
                    hmac_digest, hmac_key_version, source_type, source_id,
                    observed_at, recorded_at, status
                ) VALUES (?, ?, 'plate', NULL, ?, ?, ?, 'listing_draft', ?, ?, ?, 'active')
                """,
                (
                    str(uuid4()),
                    vehicle_id,
                    plate_masked,
                    plate_hmac,
                    plate_key_version,
                    draft_id,
                    now,
                    now,
                ),
            )
        if exterior_color:
            self.conn.execute(
                """
                INSERT INTO vehicle_attribute_observations (
                    id, vehicle_id, attribute_key, value_text, masked_value,
                    hmac_digest, hmac_key_version, source_type, source_id,
                    observed_at, recorded_at, status
                ) VALUES (
                    ?, ?, 'exterior_color', ?, NULL, NULL, NULL,
                    'listing_draft', ?, ?, ?, 'active'
                )
                """,
                (str(uuid4()), vehicle_id, exterior_color, draft_id, now, now),
            )
        if interior_color:
            self.conn.execute(
                """
                INSERT INTO vehicle_attribute_observations (
                    id, vehicle_id, attribute_key, value_text, masked_value,
                    hmac_digest, hmac_key_version, source_type, source_id,
                    observed_at, recorded_at, status
                ) VALUES (
                    ?, ?, 'interior_color', ?, NULL, NULL, NULL,
                    'listing_draft', ?, ?, ?, 'active'
                )
                """,
                (str(uuid4()), vehicle_id, interior_color, draft_id, now, now),
            )

    def resolve_draft_identity(
        self,
        *,
        user_id: str,
        draft_id: str,
        identifier_type: str,
        identifier_value: str,
        plate_value: str | None = None,
        plate_country_code: str | None = None,
        confirm_mismatch: bool = False,
        apply_canonical_attributes: bool = False,
    ) -> dict[str, Any]:
        """Valida VIN/Chassi (+ placa opcional) e vincula/promove o veículo do rascunho."""
        draft_row = self.conn.execute(
            """
            SELECT id, vehicle_id, status
            FROM listing_drafts
            WHERE id = ?
            """,
            (draft_id,),
        ).fetchone()
        if draft_row is None:
            raise ResourceNotFoundError("Rascunho não encontrado.")
        if str(draft_row[2]) == "published":
            raise BusinessRuleError("Não é possível alterar o VIN/Chassi de um anúncio publicado.")

        current_vehicle_id = str(draft_row[1])
        draft_veh = self._load_sanitized_vehicle_snapshot(current_vehicle_id)
        if draft_veh is None:
            raise ResourceNotFoundError("Registro de veículo vinculado ao rascunho não encontrado.")

        try:
            validated_id = validate_and_mask_identifier(identifier_value, identifier_type)
        except IdentifierValidationError as exc:
            raise BusinessRuleError(str(exc)) from exc

        validated_plate = None
        if plate_value and plate_value.strip():
            cc = plate_country_code or str(draft_veh["saleCountryCode"] or "BR")
            try:
                validated_plate = validate_and_mask_plate(plate_value, cc)
            except IdentifierValidationError as exc:
                raise BusinessRuleError(str(exc)) from exc

        now = _utc_now()

        # Lookup dual: HMAC-SHA-256 novo com fallback no SHA-256 legado (Decisão A6)
        existing_ident = self.conn.execute(
            """
            SELECT id, vehicle_id, hmac_digest, masked_value, validation_status
            FROM vehicle_identifiers
            WHERE identifier_type = ? AND (hmac_digest = ? OR normalized_hash = ?)
            LIMIT 1
            """,
            (
                validated_id.identifier_type,
                validated_id.hmac_digest,
                validated_id.normalized_hash,
            ),
        ).fetchone()

        plate_masked = validated_plate.masked_value if validated_plate else None
        plate_hmac = validated_plate.hmac_digest if validated_plate else None
        plate_kv = validated_plate.hmac_key_version if validated_plate else None

        if existing_ident is not None:
            ident_id = str(existing_ident[0])
            canonical_vehicle_id = str(existing_ident[1])
            legacy_missing_hmac = existing_ident[2] is None
            canonical_veh = self._load_sanitized_vehicle_snapshot(canonical_vehicle_id)
            if canonical_veh is None:
                raise ResourceNotFoundError("Identidade canônica não encontrada.")

            # Caso 2A: já aponta para o mesmo veículo (ex.: revalidação ou importação da Garagem)
            if canonical_vehicle_id == current_vehicle_id:
                def _reconfirm() -> None:
                    if legacy_missing_hmac:
                        self.conn.execute(
                            """
                            UPDATE vehicle_identifiers
                            SET hmac_digest = ?, hmac_key_version = ?, market_code = ?
                            WHERE id = ?
                            """,
                            (
                                validated_id.hmac_digest,
                                validated_id.hmac_key_version,
                                str(draft_veh["originMarketCode"]),
                                ident_id,
                            ),
                        )
                    if canonical_veh["status"] == "provisional_draft":
                        self.conn.execute(
                            """
                            UPDATE vehicles SET status = 'registered', updated_at = ?
                            WHERE id = ?
                            """,
                            (now, canonical_vehicle_id),
                        )
                    self.conn.execute(
                        """
                        UPDATE listing_drafts
                        SET identity_resolution_status = 'resolved_existing',
                            identity_mismatch_json = NULL,
                            updated_at = ?
                        WHERE id = ?
                        """,
                        (now, draft_id),
                    )
                    self._record_attribute_observations(
                        vehicle_id=canonical_vehicle_id,
                        draft_id=draft_id,
                        plate_masked=plate_masked,
                        plate_hmac=plate_hmac,
                        plate_key_version=plate_kv,
                        exterior_color=None,
                        interior_color=None,
                        now=now,
                    )
                    self.conn.commit()

                run_with_lock_retry(_reconfirm)
                return {
                    "resolutionStatus": "resolved_existing",
                    "canonicalVehicleId": canonical_vehicle_id,
                    "maskedIdentifier": validated_id.masked_value,
                    "maskedPlate": plate_masked,
                    "identifierType": validated_id.identifier_type,
                    "validationStatus": validated_id.validation_status,
                    "upgradedLegacyHash": legacy_missing_hmac,
                    "mismatchedFields": [],
                    "draftSummary": None,
                    "canonicalSummary": None,
                    "message": "VIN/Chassi validado e vinculado ao veículo.",
                }

            # Caso 2B: VIN pertence a outro veículo canônico — verificar divergências (A4)
            mismatched_fields: list[str] = []
            if draft_veh["manufactureYear"] != canonical_veh["manufactureYear"]:
                mismatched_fields.append("manufactureYear")
            if draft_veh["modelYear"] != canonical_veh["modelYear"]:
                mismatched_fields.append("modelYear")
            if (
                draft_veh["configurationId"] is not None
                and canonical_veh["configurationId"] is not None
                and draft_veh["configurationId"] != canonical_veh["configurationId"]
            ):
                mismatched_fields.append("configuration")

            # Apenas dados sanitizados do catálogo/anos — ZERO PII de outro anunciante!
            sanitized_draft = {
                "configurationId": draft_veh["configurationId"],
                "configurationSummary": draft_veh["configurationSummary"],
                "manufactureYear": draft_veh["manufactureYear"],
                "modelYear": draft_veh["modelYear"],
            }
            sanitized_canonical = {
                "configurationId": canonical_veh["configurationId"],
                "configurationSummary": canonical_veh["configurationSummary"],
                "manufactureYear": canonical_veh["manufactureYear"],
                "modelYear": canonical_veh["modelYear"],
            }
            mismatch_payload = {
                "mismatchedFields": mismatched_fields,
                "draftSummary": sanitized_draft,
                "canonicalSummary": sanitized_canonical,
            }

            if mismatched_fields and not confirm_mismatch and not apply_canonical_attributes:
                def _store_mismatch() -> None:
                    self.conn.execute(
                        """
                        UPDATE listing_drafts
                        SET identity_resolution_status = 'mismatch_detected',
                            identity_mismatch_json = ?,
                            updated_at = ?
                        WHERE id = ?
                        """,
                        (json.dumps(mismatch_payload), now, draft_id),
                    )
                    self.conn.commit()

                run_with_lock_retry(_store_mismatch)
                return {
                    "resolutionStatus": "mismatch_detected",
                    "canonicalVehicleId": None,
                    "maskedIdentifier": validated_id.masked_value,
                    "maskedPlate": plate_masked,
                    "identifierType": validated_id.identifier_type,
                    "validationStatus": validated_id.validation_status,
                    "upgradedLegacyHash": False,
                    "mismatchedFields": mismatched_fields,
                    "draftSummary": sanitized_draft,
                    "canonicalSummary": sanitized_canonical,
                    "message": (
                        "Este VIN/Chassi já possui registro com dados técnicos diferentes. "
                        "Compare abaixo antes de continuar."
                    ),
                }

            # Reapontar atomicamente rascunho + mídias para o veículo canônico (D12)
            has_unresolved_mismatch = bool(mismatched_fields and not apply_canonical_attributes)
            next_res_status = (
                "mismatch_flagged" if has_unresolved_mismatch else "resolved_existing"
            )
            audit_action = (
                "linked_existing_mismatch" if has_unresolved_mismatch else "linked_existing"
            )
            review_status = "pending_review" if has_unresolved_mismatch else "none"

            def _link_existing() -> None:
                if legacy_missing_hmac:
                    self.conn.execute(
                        """
                        UPDATE vehicle_identifiers
                        SET hmac_digest = ?, hmac_key_version = ?, market_code = ?
                        WHERE id = ?
                        """,
                        (
                            validated_id.hmac_digest,
                            validated_id.hmac_key_version,
                            str(canonical_veh["originMarketCode"]),
                            ident_id,
                        ),
                    )
                wp_row = self.conn.execute(
                    "SELECT wizard_payload_json FROM listing_drafts WHERE id = ?",
                    (draft_id,),
                ).fetchone()
                wp_dict: dict[str, Any] = {}
                if wp_row and wp_row[0]:
                    try:
                        parsed_wp = json.loads(str(wp_row[0]))
                        if isinstance(parsed_wp, dict):
                            wp_dict = parsed_wp
                    except (ValueError, TypeError):
                        wp_dict = {}
                if (
                    draft_veh["currentOdometerKm"] is not None
                    and wp_dict.get("declaredOdometerKm") is None
                ):
                    wp_dict["declaredOdometerKm"] = draft_veh["currentOdometerKm"]
                next_wp_json = json.dumps(wp_dict, ensure_ascii=False) if wp_dict else None
                self.conn.execute(
                    """
                    UPDATE listing_drafts
                    SET vehicle_id = ?,
                        identity_resolution_status = ?,
                        identity_mismatch_json = ?,
                        wizard_payload_json = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        canonical_vehicle_id,
                        next_res_status,
                        json.dumps(mismatch_payload) if has_unresolved_mismatch else None,
                        next_wp_json,
                        now,
                        draft_id,
                    ),
                )
                self.conn.execute(
                    """
                    UPDATE media_assets
                    SET vehicle_id = ?, updated_at = ?
                    WHERE draft_id = ?
                    """,
                    (canonical_vehicle_id, now, draft_id),
                )
                self.conn.execute(
                    """
                    UPDATE vehicle_documents
                    SET vehicle_id = ?, updated_at = ?
                    WHERE draft_id = ?
                    """,
                    (canonical_vehicle_id, now, draft_id),
                )
                if draft_veh["status"] == "provisional_draft":
                    other_draft = self.conn.execute(
                        "SELECT 1 FROM listing_drafts WHERE vehicle_id = ? AND id != ? LIMIT 1",
                        (current_vehicle_id, draft_id),
                    ).fetchone()
                    other_listing = self.conn.execute(
                        "SELECT 1 FROM listings WHERE vehicle_id = ? LIMIT 1",
                        (current_vehicle_id,),
                    ).fetchone()
                    if other_draft is None and other_listing is None:
                        self.conn.execute(
                            """
                            UPDATE vehicles
                            SET status = 'merged_placeholder',
                                merged_into_vehicle_id = ?,
                                updated_at = ?
                            WHERE id = ?
                            """,
                            (canonical_vehicle_id, now, current_vehicle_id),
                        )
                self.conn.execute(
                    """
                    INSERT INTO vehicle_identity_audit (
                        id, provisional_vehicle_id, canonical_vehicle_id, draft_id,
                        actor_user_id, resolution_action, mismatch_json, review_status, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        current_vehicle_id if draft_veh["status"] == "provisional_draft" else None,
                        canonical_vehicle_id,
                        draft_id,
                        user_id,
                        audit_action,
                        json.dumps(mismatch_payload) if has_unresolved_mismatch else None,
                        review_status,
                        now,
                    ),
                )
                self._record_attribute_observations(
                    vehicle_id=canonical_vehicle_id,
                    draft_id=draft_id,
                    plate_masked=plate_masked,
                    plate_hmac=plate_hmac,
                    plate_key_version=plate_kv,
                    exterior_color=draft_veh["exteriorColor"],
                    interior_color=draft_veh["interiorColor"],
                    now=now,
                )
                self.conn.commit()

            run_with_lock_retry(_link_existing)
            return {
                "resolutionStatus": next_res_status,
                "canonicalVehicleId": canonical_vehicle_id,
                "maskedIdentifier": validated_id.masked_value,
                "maskedPlate": plate_masked,
                "identifierType": validated_id.identifier_type,
                "validationStatus": validated_id.validation_status,
                "upgradedLegacyHash": legacy_missing_hmac,
                "mismatchedFields": mismatched_fields if has_unresolved_mismatch else [],
                "draftSummary": sanitized_draft if has_unresolved_mismatch else None,
                "canonicalSummary": sanitized_canonical if has_unresolved_mismatch else None,
                "message": (
                    "Veículo vinculado com alerta interno para revisão de divergência."
                    if has_unresolved_mismatch
                    else "VIN/Chassi validado e vinculado ao histórico permanente do veículo."
                ),
            }

        # Caso 1: VIN inédito — promove veículo provisório (ou registra identificador no atual)
        def _promote_new() -> None:
            existing_on_draft_veh = self.conn.execute(
                "SELECT id FROM vehicle_identifiers WHERE vehicle_id = ? LIMIT 1",
                (current_vehicle_id,),
            ).fetchone()
            if existing_on_draft_veh is not None:
                self.conn.execute(
                    """
                    UPDATE vehicle_identifiers
                    SET identifier_type = ?, normalized_hash = ?, hmac_digest = ?,
                        hmac_key_version = ?, market_code = ?, masked_value = ?,
                        is_iso_standard = ?, validation_status = ?
                    WHERE id = ?
                    """,
                    (
                        validated_id.identifier_type,
                        validated_id.normalized_hash,
                        validated_id.hmac_digest,
                        validated_id.hmac_key_version,
                        str(draft_veh["originMarketCode"]),
                        validated_id.masked_value,
                        1 if validated_id.is_iso_standard else 0,
                        validated_id.validation_status,
                        str(existing_on_draft_veh[0]),
                    ),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO vehicle_identifiers (
                        id, vehicle_id, identifier_type, normalized_hash,
                        hmac_digest, hmac_key_version, market_code,
                        masked_value, is_iso_standard, validation_status, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid4()),
                        current_vehicle_id,
                        validated_id.identifier_type,
                        validated_id.normalized_hash,
                        validated_id.hmac_digest,
                        validated_id.hmac_key_version,
                        str(draft_veh["originMarketCode"]),
                        validated_id.masked_value,
                        1 if validated_id.is_iso_standard else 0,
                        validated_id.validation_status,
                        now,
                    ),
                )
            self.conn.execute(
                "UPDATE vehicles SET status = 'registered', updated_at = ? WHERE id = ?",
                (now, current_vehicle_id),
            )
            self.conn.execute(
                """
                UPDATE listing_drafts
                SET identity_resolution_status = 'resolved_new',
                    identity_mismatch_json = NULL,
                    updated_at = ?
                WHERE id = ?
                """,
                (now, draft_id),
            )
            self.conn.execute(
                """
                INSERT INTO vehicle_identity_audit (
                    id, provisional_vehicle_id, canonical_vehicle_id, draft_id,
                    actor_user_id, resolution_action, mismatch_json, review_status, created_at
                ) VALUES (?, ?, ?, ?, ?, 'promoted_new', NULL, 'none', ?)
                """,
                (
                    str(uuid4()),
                    current_vehicle_id if draft_veh["status"] == "provisional_draft" else None,
                    current_vehicle_id,
                    draft_id,
                    user_id,
                    now,
                ),
            )
            self._record_attribute_observations(
                vehicle_id=current_vehicle_id,
                draft_id=draft_id,
                plate_masked=plate_masked,
                plate_hmac=plate_hmac,
                plate_key_version=plate_kv,
                exterior_color=draft_veh["exteriorColor"],
                interior_color=draft_veh["interiorColor"],
                now=now,
            )
            self.conn.commit()

        run_with_lock_retry(_promote_new)
        return {
            "resolutionStatus": "resolved_new",
            "canonicalVehicleId": current_vehicle_id,
            "maskedIdentifier": validated_id.masked_value,
            "maskedPlate": plate_masked,
            "identifierType": validated_id.identifier_type,
            "validationStatus": validated_id.validation_status,
            "upgradedLegacyHash": False,
            "mismatchedFields": [],
            "draftSummary": None,
            "canonicalSummary": None,
            "message": "VIN/Chassi validado! Identidade permanente criada para este veículo.",
        }
