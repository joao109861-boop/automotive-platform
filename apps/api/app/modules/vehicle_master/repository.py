"""Repositório parametrizado para Catálogo Técnico (Vehicle Master) e Unidades Físicas."""

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from app.core.database import run_with_lock_retry
from app.modules.identity.repository import (
    BusinessRuleError,
    IdentityRepository,
    PermissionDeniedError,
    ResourceNotFoundError,
)
from app.modules.vehicle_master.normalization import (
    IdentifierValidationError,
    normalize_consumption_kml_x10,
    normalize_power_kw_and_hp,
    normalize_torque_nm,
    validate_and_mask_identifier,
)
from app.modules.vehicle_master.schemas import (
    ConfigurationDetailRead,
    ConfigurationSummaryRead,
    FixtureImportResult,
    MakeRead,
    MarketRead,
    SpecificationOverrideRequest,
    SpecificationProvenanceRead,
    VehicleCreateRequest,
    VehicleIdentifierUpdateRequest,
    VehicleRead,
)

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "authorized_catalog_fixture.json"


class DuplicateIdentifierError(Exception):
    """Lançada quando o hash normalizado de VIN/chassi já está cadastrado."""


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class VehicleMasterRepository:
    """Operações SQL parametrizadas de catálogo multi-mercado e veículos físicos."""

    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def import_authorized_fixture(self) -> FixtureImportResult:
        raw_doc = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        source_meta = raw_doc["source"]
        now = _utc_now()
        source_id = "src-authorized-fixture"
        configs_count = 0
        specs_count = 0

        def _import() -> None:
            nonlocal configs_count, specs_count
            self.conn.execute(
                """
                INSERT INTO specification_sources (
                    id, source_key, name, source_type, license_status,
                    source_url, version_tag, ingested_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(source_key) DO UPDATE SET
                    version_tag = excluded.version_tag,
                    ingested_at = excluded.ingested_at
                """,
                (
                    source_id,
                    source_meta["sourceKey"],
                    source_meta["name"],
                    source_meta["sourceType"],
                    source_meta["licenseStatus"],
                    source_meta["sourceUrl"],
                    source_meta["versionTag"],
                    now,
                ),
            )
            source_row = self.conn.execute(
                "SELECT id FROM specification_sources WHERE source_key = ?",
                (source_meta["sourceKey"],),
            ).fetchone()
            actual_source_id = str(source_row[0])

            for mkt in raw_doc["markets"]:
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO markets (code, name, default_steering, unit_system)
                    VALUES (?, ?, ?, ?)
                    """,
                    (mkt["code"], mkt["name"], mkt["defaultSteering"], mkt["unitSystem"]),
                )

            for entry in raw_doc["entries"]:
                mfr = entry["manufacturer"]
                make = entry["make"]
                model = entry["model"]
                gen = entry["generation"]
                my = entry["modelYear"]
                trim = entry["trim"]
                eng = entry["engine"]
                tr = entry["transmission"]
                dims = entry["dimensions"]

                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO manufacturers (id, name, country_code, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (mfr["id"], mfr["name"], mfr["countryCode"], now),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO makes (id, manufacturer_id, name, slug, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (make["id"], mfr["id"], make["name"], make["slug"], now),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO vehicle_models (
                        id, make_id, name, slug, body_style, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        model["id"],
                        make["id"],
                        model["name"],
                        model["slug"],
                        model["bodyStyle"],
                        now,
                    ),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO generations (
                        id, model_id, code, name, start_year, end_year, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        gen["id"],
                        model["id"],
                        gen["code"],
                        gen["name"],
                        gen["startYear"],
                        gen["endYear"],
                        now,
                    ),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO model_years (id, generation_id, model_year, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (my["id"], gen["id"], my["year"], now),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO trims (
                        id, model_year_id, market_code, name, slug, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        trim["id"],
                        my["id"],
                        trim["marketCode"],
                        trim["name"],
                        trim["slug"],
                        now,
                    ),
                )

                kw_x10, hp = normalize_power_kw_and_hp(eng["powerValue"], eng["powerUnit"])
                torque_nm = normalize_torque_nm(eng["torqueValue"], eng["torqueUnit"])
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO engines (
                        id, code, displacement_cc, cylinders, aspiration, fuel_type,
                        power_kw_x10, power_hp, torque_nm, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        eng["id"],
                        eng["code"],
                        eng["displacementCc"],
                        eng["cylinders"],
                        eng["aspiration"],
                        eng["fuelType"],
                        kw_x10,
                        hp,
                        torque_nm,
                        now,
                    ),
                )
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO transmissions (
                        id, code, transmission_type, gears, drivetrain, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (tr["id"], tr["code"], tr["type"], tr["gears"], tr["drivetrain"], now),
                )

                urban_x10 = (
                    normalize_consumption_kml_x10(
                        entry["urbanConsumption"]["value"], entry["urbanConsumption"]["unit"]
                    )
                    if entry["urbanConsumption"]
                    else None
                )
                highway_x10 = (
                    normalize_consumption_kml_x10(
                        entry["highwayConsumption"]["value"], entry["highwayConsumption"]["unit"]
                    )
                    if entry["highwayConsumption"]
                    else None
                )

                cfg_id = entry["id"]
                self.conn.execute(
                    """
                    INSERT INTO vehicle_configurations (
                        id, trim_id, market_code, engine_id, transmission_id, body_style,
                        steering_default, urban_consumption_kml_x10, highway_consumption_kml_x10,
                        range_km, length_mm, width_mm, height_mm, wheelbase_mm, curb_weight_kg,
                        payload_kg, towing_capacity_kg, equipment_json, safety_json, options_json,
                        created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at
                    """,
                    (
                        cfg_id,
                        trim["id"],
                        trim["marketCode"],
                        eng["id"],
                        tr["id"],
                        model["bodyStyle"],
                        entry["steeringDefault"],
                        urban_x10,
                        highway_x10,
                        entry["rangeKm"],
                        dims["lengthMm"],
                        dims["widthMm"],
                        dims["heightMm"],
                        dims["wheelbaseMm"],
                        dims["curbWeightKg"],
                        dims["payloadKg"],
                        dims["towingCapacityKg"],
                        json.dumps(entry["equipment"], ensure_ascii=False),
                        json.dumps(entry["safety"], ensure_ascii=False),
                        json.dumps(entry["options"], ensure_ascii=False),
                        now,
                        now,
                    ),
                )
                configs_count += 1

                spec_rows = [
                    (
                        "power",
                        str(eng["powerValue"]),
                        eng["powerUnit"],
                        str(hp),
                        "hp",
                        "available",
                    ),
                    (
                        "torque",
                        str(eng["torqueValue"]),
                        eng["torqueUnit"],
                        str(torque_nm),
                        "Nm",
                        "available",
                    ),
                    (
                        "urban_consumption",
                        str(entry["urbanConsumption"]["value"])
                        if entry["urbanConsumption"]
                        else None,
                        entry["urbanConsumption"]["unit"] if entry["urbanConsumption"] else None,
                        f"{urban_x10 / 10:.1f}" if urban_x10 is not None else None,
                        "km/L" if urban_x10 is not None else None,
                        "available" if urban_x10 is not None else "unavailable",
                    ),
                    (
                        "towing_capacity",
                        str(dims["towingCapacityKg"])
                        if dims["towingCapacityKg"] is not None
                        else None,
                        "kg" if dims["towingCapacityKg"] is not None else None,
                        str(dims["towingCapacityKg"])
                        if dims["towingCapacityKg"] is not None
                        else None,
                        "kg" if dims["towingCapacityKg"] is not None else None,
                        "available" if dims["towingCapacityKg"] is not None else "unavailable",
                    ),
                    (
                        "electric_or_total_range",
                        str(entry["rangeKm"]) if entry["rangeKm"] is not None else None,
                        "km" if entry["rangeKm"] is not None else None,
                        str(entry["rangeKm"]) if entry["rangeKm"] is not None else None,
                        "km" if entry["rangeKm"] is not None else None,
                        "available" if entry["rangeKm"] is not None else "unavailable",
                    ),
                ]

                for field_key, v_raw, r_unit, v_norm, n_unit, avail in spec_rows:
                    self.conn.execute(
                        """
                        INSERT INTO specifications (
                            id, configuration_id, field_key, value_raw, raw_unit,
                            value_normalized, normalized_unit, availability, source_id,
                            confidence, evidence_ref, observed_at, is_editorial_override,
                            reviewed_by_user_id
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)
                        ON CONFLICT(configuration_id, field_key, source_id) DO UPDATE SET
                            value_raw = excluded.value_raw,
                            value_normalized = excluded.value_normalized,
                            availability = excluded.availability,
                            observed_at = excluded.observed_at
                        """,
                        (
                            str(uuid4()),
                            cfg_id,
                            field_key,
                            v_raw,
                            r_unit,
                            v_norm,
                            n_unit,
                            avail,
                            actual_source_id,
                            "high" if avail == "available" else "not_reported",
                            entry["evidenceRef"],
                            now,
                        ),
                    )
                    specs_count += 1

            self.conn.commit()

        run_with_lock_retry(_import)
        return FixtureImportResult(
            source_key=source_meta["sourceKey"],
            configurations_imported=configs_count,
            specifications_imported=specs_count,
        )

    def list_markets(self) -> list[MarketRead]:
        rows = self.conn.execute(
            "SELECT code, name, default_steering, unit_system FROM markets ORDER BY code ASC"
        ).fetchall()
        return [
            MarketRead(code=r[0], name=str(r[1]), default_steering=r[2], unit_system=str(r[3]))
            for r in rows
        ]

    def list_makes(self) -> list[MakeRead]:
        rows = self.conn.execute(
            """
            SELECT mk.id, mfr.name, mk.name, mk.slug
            FROM makes mk
            INNER JOIN manufacturers mfr ON mfr.id = mk.manufacturer_id
            ORDER BY mk.name ASC
            """
        ).fetchall()
        return [
            MakeRead(id=str(r[0]), manufacturer_name=str(r[1]), name=str(r[2]), slug=str(r[3]))
            for r in rows
        ]

    def list_configurations(
        self,
        *,
        market_code: str | None = None,
        make_slug: str | None = None,
        model_year: int | None = None,
        fuel_type: str | None = None,
        query: str | None = None,
    ) -> list[ConfigurationSummaryRead]:
        clauses: list[str] = ["1 = 1"]
        params: list[Any] = []

        if market_code:
            clauses.append("vc.market_code = ?")
            params.append(market_code.strip().upper())
        if make_slug:
            clauses.append("mk.slug = ?")
            params.append(make_slug.strip().lower())
        if model_year is not None:
            clauses.append("my.model_year = ?")
            params.append(model_year)
        if fuel_type:
            clauses.append("eng.fuel_type = ?")
            params.append(fuel_type.strip().lower())
        if query and query.strip():
            like = f"%{query.strip().lower()}%"
            clauses.append(
                "(lower(mk.name) LIKE ? OR lower(vm.name) LIKE ? OR lower(trm.name) LIKE ?)"
            )
            params.extend([like, like, like])

        where_sql = " AND ".join(clauses)
        sql = f"""
            SELECT vc.id, mk.name, mk.slug, vm.name, gen.name, my.model_year, vc.market_code,
                   trm.name, vc.body_style, vc.steering_default, eng.code, eng.fuel_type,
                   eng.power_hp, eng.torque_nm, trn.transmission_type, trn.drivetrain
            FROM vehicle_configurations vc
            INNER JOIN trims trm ON trm.id = vc.trim_id
            INNER JOIN model_years my ON my.id = trm.model_year_id
            INNER JOIN generations gen ON gen.id = my.generation_id
            INNER JOIN vehicle_models vm ON vm.id = gen.model_id
            INNER JOIN makes mk ON mk.id = vm.make_id
            INNER JOIN engines eng ON eng.id = vc.engine_id
            INNER JOIN transmissions trn ON trn.id = vc.transmission_id
            WHERE {where_sql}
            ORDER BY my.model_year DESC, mk.name ASC, vm.name ASC, vc.market_code ASC
        """
        rows = self.conn.execute(sql, tuple(params)).fetchall()
        return [
            ConfigurationSummaryRead(
                id=str(r[0]),
                make_name=str(r[1]),
                make_slug=str(r[2]),
                model_name=str(r[3]),
                generation_name=str(r[4]),
                model_year=int(r[5]),
                market_code=r[6],
                trim_name=str(r[7]),
                body_style=str(r[8]),
                steering_default=r[9],
                engine_code=str(r[10]),
                fuel_type=str(r[11]),
                power_hp=int(r[12]) if r[12] is not None else None,
                torque_nm=int(r[13]) if r[13] is not None else None,
                transmission_type=str(r[14]),
                drivetrain=str(r[15]),
            )
            for r in rows
        ]

    def get_configuration_detail(self, config_id: str) -> ConfigurationDetailRead:
        row = self.conn.execute(
            """
            SELECT vc.id, mk.name, mk.slug, vm.name, gen.name, my.model_year, vc.market_code,
                   trm.name, vc.body_style, vc.steering_default, eng.code, eng.fuel_type,
                   eng.power_hp, eng.torque_nm, trn.transmission_type, trn.drivetrain,
                   eng.displacement_cc, eng.power_kw_x10,
                   vc.urban_consumption_kml_x10, vc.highway_consumption_kml_x10, vc.range_km,
                   vc.length_mm, vc.width_mm, vc.height_mm, vc.wheelbase_mm,
                   vc.curb_weight_kg, vc.payload_kg, vc.towing_capacity_kg,
                   vc.equipment_json, vc.safety_json, vc.options_json
            FROM vehicle_configurations vc
            INNER JOIN trims trm ON trm.id = vc.trim_id
            INNER JOIN model_years my ON my.id = trm.model_year_id
            INNER JOIN generations gen ON gen.id = my.generation_id
            INNER JOIN vehicle_models vm ON vm.id = gen.model_id
            INNER JOIN makes mk ON mk.id = vm.make_id
            INNER JOIN engines eng ON eng.id = vc.engine_id
            INNER JOIN transmissions trn ON trn.id = vc.transmission_id
            WHERE vc.id = ?
            """,
            (config_id,),
        ).fetchone()
        if row is None:
            raise ResourceNotFoundError("Configuration not found")

        spec_rows = self.conn.execute(
            """
            SELECT sp.field_key, sp.value_raw, sp.raw_unit, sp.value_normalized,
                   sp.normalized_unit, sp.availability, ss.name, ss.source_type,
                   ss.license_status, sp.confidence, sp.evidence_ref, sp.observed_at,
                   sp.is_editorial_override
            FROM specifications sp
            INNER JOIN specification_sources ss ON ss.id = sp.source_id
            WHERE sp.configuration_id = ?
            ORDER BY sp.is_editorial_override DESC, sp.field_key ASC
            """,
            (config_id,),
        ).fetchall()

        specs = [
            SpecificationProvenanceRead(
                field_key=str(sr[0]),
                value_raw=str(sr[1]) if sr[1] is not None else None,
                raw_unit=str(sr[2]) if sr[2] is not None else None,
                value_normalized=str(sr[3]) if sr[3] is not None else None,
                normalized_unit=str(sr[4]) if sr[4] is not None else None,
                availability=sr[5],
                source_name=str(sr[6]),
                source_type=str(sr[7]),
                license_status=str(sr[8]),
                confidence=str(sr[9]),
                evidence_ref=str(sr[10]),
                observed_at=str(sr[11]),
                is_editorial_override=bool(sr[12]),
            )
            for sr in spec_rows
        ]

        return ConfigurationDetailRead(
            id=str(row[0]),
            make_name=str(row[1]),
            make_slug=str(row[2]),
            model_name=str(row[3]),
            generation_name=str(row[4]),
            model_year=int(row[5]),
            market_code=row[6],
            trim_name=str(row[7]),
            body_style=str(row[8]),
            steering_default=row[9],
            engine_code=str(row[10]),
            fuel_type=str(row[11]),
            power_hp=int(row[12]) if row[12] is not None else None,
            torque_nm=int(row[13]) if row[13] is not None else None,
            transmission_type=str(row[14]),
            drivetrain=str(row[15]),
            displacement_cc=int(row[16]) if row[16] is not None else None,
            power_kw_x10=int(row[17]) if row[17] is not None else None,
            urban_consumption_kml_x10=int(row[18]) if row[18] is not None else None,
            highway_consumption_kml_x10=int(row[19]) if row[19] is not None else None,
            range_km=int(row[20]) if row[20] is not None else None,
            length_mm=int(row[21]) if row[21] is not None else None,
            width_mm=int(row[22]) if row[22] is not None else None,
            height_mm=int(row[23]) if row[23] is not None else None,
            wheelbase_mm=int(row[24]) if row[24] is not None else None,
            curb_weight_kg=int(row[25]) if row[25] is not None else None,
            payload_kg=int(row[26]) if row[26] is not None else None,
            towing_capacity_kg=int(row[27]) if row[27] is not None else None,
            equipment=json.loads(row[28]),
            safety=json.loads(row[29]),
            options=json.loads(row[30]),
            specifications=specs,
        )

    def upsert_editorial_specification(
        self,
        admin_user_id: str,
        config_id: str,
        payload: SpecificationOverrideRequest,
    ) -> ConfigurationDetailRead:
        IdentityRepository(self.conn)._require_admin(admin_user_id)
        self.get_configuration_detail(config_id)
        now = _utc_now()
        editorial_source_key = "editorial_review_admin"

        def _upsert() -> None:
            self.conn.execute(
                """
                INSERT INTO specification_sources (
                    id, source_key, name, source_type, license_status,
                    source_url, version_tag, ingested_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(source_key) DO UPDATE SET ingested_at = excluded.ingested_at
                """,
                (
                    "src-editorial-admin",
                    editorial_source_key,
                    "Revisão Editorial Técnica",
                    "editorial_override",
                    "internal_editorial",
                    None,
                    "editorial-v1",
                    now,
                ),
            )
            src_row = self.conn.execute(
                "SELECT id FROM specification_sources WHERE source_key = ?",
                (editorial_source_key,),
            ).fetchone()
            src_id = str(src_row[0])

            self.conn.execute(
                """
                INSERT INTO specifications (
                    id, configuration_id, field_key, value_raw, raw_unit,
                    value_normalized, normalized_unit, availability, source_id,
                    confidence, evidence_ref, observed_at, is_editorial_override,
                    reviewed_by_user_id
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                ON CONFLICT(configuration_id, field_key, source_id) DO UPDATE SET
                    value_raw = excluded.value_raw,
                    raw_unit = excluded.raw_unit,
                    value_normalized = excluded.value_normalized,
                    normalized_unit = excluded.normalized_unit,
                    availability = excluded.availability,
                    confidence = excluded.confidence,
                    evidence_ref = excluded.evidence_ref,
                    observed_at = excluded.observed_at,
                    reviewed_by_user_id = excluded.reviewed_by_user_id
                """,
                (
                    str(uuid4()),
                    config_id,
                    payload.field_key,
                    payload.value_raw,
                    payload.raw_unit,
                    payload.value_normalized,
                    payload.normalized_unit,
                    payload.availability,
                    src_id,
                    payload.confidence,
                    payload.evidence_ref,
                    now,
                    admin_user_id,
                ),
            )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        IdentityRepository(self.conn).record_audit_log(
            actor_user_id=admin_user_id,
            organization_id=None,
            action="catalog.editorial_specification_updated",
            resource_type="vehicle_configuration",
            resource_id=config_id,
            metadata={"field_key": payload.field_key, "availability": payload.availability},
        )
        return self.get_configuration_detail(config_id)

    def create_vehicle(self, user_id: str, payload: VehicleCreateRequest) -> VehicleRead:
        if payload.model_year < payload.manufacture_year - 1:
            raise BusinessRuleError("model_year cannot be earlier than manufacture_year - 1")

        if payload.configuration_id:
            self.get_configuration_detail(payload.configuration_id)

        mkt_row = self.conn.execute(
            "SELECT code FROM markets WHERE code = ?",
            (payload.origin_market_code,),
        ).fetchone()
        if mkt_row is None:
            raise BusinessRuleError(f"Market {payload.origin_market_code} is not registered")

        if payload.organization_id:
            IdentityRepository(self.conn)._require_membership(
                user_id, payload.organization_id, allowed_roles=("owner", "manager", "member")
            )

        validated_id = None
        if payload.identifier_value is not None:
            try:
                validated_id = validate_and_mask_identifier(
                    payload.identifier_value, payload.identifier_type
                )
            except IdentifierValidationError as exc:
                raise BusinessRuleError(str(exc)) from exc

            existing_hash = self.conn.execute(
                """
                SELECT id FROM vehicle_identifiers
                WHERE identifier_type = ? AND (hmac_digest = ? OR normalized_hash = ?)
                """,
                (
                    validated_id.identifier_type,
                    validated_id.hmac_digest,
                    validated_id.normalized_hash,
                ),
            ).fetchone()
            if existing_hash is not None:
                raise DuplicateIdentifierError(
                    "A physical vehicle with this identifier is already registered"
                )

        vehicle_id = str(uuid4())
        ident_id = str(uuid4())
        now = _utc_now()

        def _insert() -> None:
            self.conn.execute(
                """
                INSERT INTO vehicles (
                    id, configuration_id, owner_user_id, organization_id,
                    manufacture_year, model_year, origin_market_code, sale_country_code,
                    steering_position, steering_conversion_status, exterior_color,
                    interior_color, current_odometer_km, odometer_unit,
                    status, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    vehicle_id,
                    payload.configuration_id,
                    user_id,
                    payload.organization_id,
                    payload.manufacture_year,
                    payload.model_year,
                    payload.origin_market_code,
                    payload.sale_country_code,
                    payload.steering_position,
                    payload.steering_conversion_status,
                    payload.exterior_color,
                    payload.interior_color,
                    payload.current_odometer_km,
                    payload.odometer_unit,
                    "registered",
                    now,
                    now,
                ),
            )
            if validated_id is not None:
                self.conn.execute(
                    """
                    INSERT INTO vehicle_identifiers (
                        id, vehicle_id, identifier_type, normalized_hash,
                        hmac_digest, hmac_key_version, market_code,
                        masked_value, is_iso_standard, validation_status, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        ident_id,
                        vehicle_id,
                        validated_id.identifier_type,
                        validated_id.normalized_hash,
                        validated_id.hmac_digest,
                        validated_id.hmac_key_version,
                        payload.origin_market_code,
                        validated_id.masked_value,
                        1 if validated_id.is_iso_standard else 0,
                        validated_id.validation_status,
                        now,
                    ),
                )
            self.conn.commit()

        run_with_lock_retry(_insert)
        metadata: dict[str, Any] = {
            "origin_market_code": payload.origin_market_code,
            "masked_identifier": validated_id.masked_value if validated_id is not None else None,
        }
        if validated_id is None:
            metadata["identifier_pending"] = True
        IdentityRepository(self.conn).record_audit_log(
            actor_user_id=user_id,
            organization_id=payload.organization_id,
            action="vehicle.registered",
            resource_type="vehicle",
            resource_id=vehicle_id,
            metadata=metadata,
        )
        return self.get_vehicle_for_user(user_id, vehicle_id)

    def set_vehicle_identifier(
        self,
        user_id: str,
        vehicle_id: str,
        payload: VehicleIdentifierUpdateRequest,
    ) -> VehicleRead:
        existing_vehicle = self.get_vehicle_for_user(user_id, vehicle_id)

        try:
            validated_id = validate_and_mask_identifier(
                payload.identifier_value, payload.identifier_type
            )
        except IdentifierValidationError as exc:
            raise BusinessRuleError(str(exc)) from exc

        existing_hash = self.conn.execute(
            """
            SELECT id FROM vehicle_identifiers
            WHERE identifier_type = ? AND (hmac_digest = ? OR normalized_hash = ?)
              AND vehicle_id != ?
            """,
            (
                validated_id.identifier_type,
                validated_id.hmac_digest,
                validated_id.normalized_hash,
                vehicle_id,
            ),
        ).fetchone()
        if existing_hash is not None:
            raise DuplicateIdentifierError(
                "A physical vehicle with this identifier is already registered"
            )

        existing_ident = self.conn.execute(
            "SELECT id FROM vehicle_identifiers WHERE vehicle_id = ?",
            (vehicle_id,),
        ).fetchone()
        now = _utc_now()
        ident_id = str(uuid4())

        def _upsert() -> None:
            if existing_ident is not None:
                self.conn.execute(
                    """
                    UPDATE vehicle_identifiers
                    SET identifier_type = ?, normalized_hash = ?, hmac_digest = ?,
                        hmac_key_version = ?, market_code = ?, masked_value = ?,
                        is_iso_standard = ?, validation_status = ?
                    WHERE vehicle_id = ?
                    """,
                    (
                        validated_id.identifier_type,
                        validated_id.normalized_hash,
                        validated_id.hmac_digest,
                        validated_id.hmac_key_version,
                        existing_vehicle.origin_market_code,
                        validated_id.masked_value,
                        1 if validated_id.is_iso_standard else 0,
                        validated_id.validation_status,
                        vehicle_id,
                    ),
                )
            else:
                self.conn.execute(
                    """
                    INSERT INTO vehicle_identifiers (
                        id, vehicle_id, identifier_type, normalized_hash,
                        hmac_digest, hmac_key_version, market_code,
                        masked_value, is_iso_standard, validation_status, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        ident_id,
                        vehicle_id,
                        validated_id.identifier_type,
                        validated_id.normalized_hash,
                        validated_id.hmac_digest,
                        validated_id.hmac_key_version,
                        existing_vehicle.origin_market_code,
                        validated_id.masked_value,
                        1 if validated_id.is_iso_standard else 0,
                        validated_id.validation_status,
                        now,
                    ),
                )
            self.conn.execute(
                "UPDATE vehicles SET updated_at = ? WHERE id = ?",
                (now, vehicle_id),
            )
            self.conn.commit()

        run_with_lock_retry(_upsert)
        IdentityRepository(self.conn).record_audit_log(
            actor_user_id=user_id,
            organization_id=existing_vehicle.organization_id,
            action="vehicle.identifier_registered",
            resource_type="vehicle",
            resource_id=vehicle_id,
            metadata={
                "identifier_type": validated_id.identifier_type,
                "masked_identifier": validated_id.masked_value,
            },
        )
        return self.get_vehicle_for_user(user_id, vehicle_id)

    def _row_to_vehicle(self, r: Any) -> VehicleRead:
        summary = f"{r[17]} {r[18]} · {r[19]}" if r[17] else None
        has_identifier = r[15] is not None
        return VehicleRead(
            id=str(r[0]),
            configuration_id=str(r[1]) if r[1] else None,
            configuration_summary=summary,
            owner_user_id=str(r[2]),
            organization_id=str(r[3]) if r[3] else None,
            manufacture_year=int(r[4]),
            model_year=int(r[5]),
            origin_market_code=r[6],
            sale_country_code=r[7],
            steering_position=r[8],
            steering_conversion_status=r[9],
            exterior_color=str(r[10]) if r[10] else None,
            interior_color=str(r[21]) if len(r) > 21 and r[21] else None,
            current_odometer_km=int(r[11]) if r[11] is not None else None,
            odometer_unit="mi" if len(r) > 22 and str(r[22] or "km") == "mi" else "km",
            status=str(r[12]),
            created_at=str(r[13]),
            identifier_type=r[14] if has_identifier else None,
            masked_identifier=str(r[15]) if has_identifier else "VIN/chassi pendente",
            has_identifier=has_identifier,
            is_iso_standard=bool(r[16]) if r[16] is not None else False,
            validation_status=str(r[20]) if r[20] is not None else "pending",
        )

    def list_vehicles_for_user(self, user_id: str) -> list[VehicleRead]:
        rows = self.conn.execute(
            """
            SELECT v.id, v.configuration_id, v.owner_user_id, v.organization_id,
                   v.manufacture_year, v.model_year, v.origin_market_code, v.sale_country_code,
                   v.steering_position, v.steering_conversion_status, v.exterior_color,
                   v.current_odometer_km, v.status, v.created_at,
                   vi.identifier_type, vi.masked_value, vi.is_iso_standard,
                   mk.name, vm.name, trm.name, vi.validation_status,
                   v.interior_color, v.odometer_unit
            FROM vehicles v
            LEFT JOIN vehicle_identifiers vi ON vi.vehicle_id = v.id
            LEFT JOIN vehicle_configurations vc ON vc.id = v.configuration_id
            LEFT JOIN trims trm ON trm.id = vc.trim_id
            LEFT JOIN model_years my ON my.id = trm.model_year_id
            LEFT JOIN generations gen ON gen.id = my.generation_id
            LEFT JOIN vehicle_models vm ON vm.id = gen.model_id
            LEFT JOIN makes mk ON mk.id = vm.make_id
            WHERE v.status NOT IN ('provisional_draft', 'merged_placeholder')
              AND (
                v.owner_user_id = ?
                OR v.organization_id IN (
                    SELECT organization_id FROM memberships WHERE user_id = ? AND status = 'active'
                )
              )
            ORDER BY v.created_at DESC
            """,
            (user_id, user_id),
        ).fetchall()
        return [self._row_to_vehicle(r) for r in rows]

    def get_vehicle_for_user(self, user_id: str, vehicle_id: str) -> VehicleRead:
        row = self.conn.execute(
            """
            SELECT v.id, v.configuration_id, v.owner_user_id, v.organization_id,
                   v.manufacture_year, v.model_year, v.origin_market_code, v.sale_country_code,
                   v.steering_position, v.steering_conversion_status, v.exterior_color,
                   v.current_odometer_km, v.status, v.created_at,
                   vi.identifier_type, vi.masked_value, vi.is_iso_standard,
                   mk.name, vm.name, trm.name, vi.validation_status,
                   v.interior_color, v.odometer_unit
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
        if row is None:
            raise ResourceNotFoundError("Vehicle not found")

        owner_id = str(row[2])
        org_id = str(row[3]) if row[3] else None

        is_authorized = owner_id == user_id
        if not is_authorized and org_id:
            mem = self.conn.execute(
                """
                SELECT id FROM memberships
                WHERE organization_id = ? AND user_id = ? AND status = 'active'
                """,
                (org_id, user_id),
            ).fetchone()
            is_authorized = mem is not None

        if not is_authorized:
            IdentityRepository(self.conn).record_audit_log(
                actor_user_id=user_id,
                organization_id=org_id,
                action="auth.access_denied",
                resource_type="vehicle",
                resource_id=vehicle_id,
                metadata={"reason": "vehicle_cross_tenant_idor"},
            )
            raise PermissionDeniedError("You do not have access to this physical vehicle")

        return self._row_to_vehicle(row)
