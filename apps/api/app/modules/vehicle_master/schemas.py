"""Schemas Pydantic v2 do módulo Vehicle Master (Catálogo e Unidade Física)."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator

MarketCode = Literal["BR", "PY", "JP", "US", "AR", "EU"]
CountryCode = Literal["BR", "PY"]
SteeringPosition = Literal["LHD", "RHD"]
SteeringConversionStatus = Literal["original", "converted_documented", "converted_unverified"]
IdentifierType = Literal["vin_iso17", "chassis_jdm", "chassis_non_standard"]


class MarketRead(BaseModel):
    code: MarketCode
    name: str
    default_steering: SteeringPosition = Field(alias="defaultSteering")
    unit_system: str = Field(alias="unitSystem")

    model_config = {"populate_by_name": True}


class MakeRead(BaseModel):
    id: str
    manufacturer_name: str = Field(alias="manufacturerName")
    name: str
    slug: str

    model_config = {"populate_by_name": True}


class SpecificationProvenanceRead(BaseModel):
    field_key: str = Field(alias="fieldKey")
    value_raw: str | None = Field(default=None, alias="valueRaw")
    raw_unit: str | None = Field(default=None, alias="rawUnit")
    value_normalized: str | None = Field(default=None, alias="valueNormalized")
    normalized_unit: str | None = Field(default=None, alias="normalizedUnit")
    availability: Literal["available", "unavailable"]
    source_name: str = Field(alias="sourceName")
    source_type: str = Field(alias="sourceType")
    license_status: str = Field(alias="licenseStatus")
    confidence: str
    evidence_ref: str = Field(alias="evidenceRef")
    observed_at: str = Field(alias="observedAt")
    is_editorial_override: bool = Field(alias="isEditorialOverride")

    model_config = {"populate_by_name": True}


class ConfigurationSummaryRead(BaseModel):
    id: str
    make_name: str = Field(alias="makeName")
    make_slug: str = Field(alias="makeSlug")
    model_name: str = Field(alias="modelName")
    generation_name: str = Field(alias="generationName")
    model_year: int = Field(alias="modelYear")
    market_code: MarketCode = Field(alias="marketCode")
    trim_name: str = Field(alias="trimName")
    body_style: str = Field(alias="bodyStyle")
    steering_default: SteeringPosition = Field(alias="steeringDefault")
    engine_code: str = Field(alias="engineCode")
    fuel_type: str = Field(alias="fuelType")
    power_hp: int | None = Field(default=None, alias="powerHp")
    torque_nm: int | None = Field(default=None, alias="torqueNm")
    transmission_type: str = Field(alias="transmissionType")
    drivetrain: str

    model_config = {"populate_by_name": True}


class ConfigurationDetailRead(ConfigurationSummaryRead):
    displacement_cc: int | None = Field(default=None, alias="displacementCc")
    power_kw_x10: int | None = Field(default=None, alias="powerKwX10")
    urban_consumption_kml_x10: int | None = Field(default=None, alias="urbanConsumptionKmlX10")
    highway_consumption_kml_x10: int | None = Field(default=None, alias="highwayConsumptionKmlX10")
    range_km: int | None = Field(default=None, alias="rangeKm")
    length_mm: int | None = Field(default=None, alias="lengthMm")
    width_mm: int | None = Field(default=None, alias="widthMm")
    height_mm: int | None = Field(default=None, alias="heightMm")
    wheelbase_mm: int | None = Field(default=None, alias="wheelbaseMm")
    curb_weight_kg: int | None = Field(default=None, alias="curbWeightKg")
    payload_kg: int | None = Field(default=None, alias="payloadKg")
    towing_capacity_kg: int | None = Field(default=None, alias="towingCapacityKg")
    equipment: list[str]
    safety: list[str]
    options: list[str]
    specifications: list[SpecificationProvenanceRead]


class SpecificationOverrideRequest(BaseModel):
    field_key: str = Field(alias="fieldKey", min_length=2, max_length=60)
    value_raw: str | None = Field(default=None, alias="valueRaw", max_length=120)
    raw_unit: str | None = Field(default=None, alias="rawUnit", max_length=24)
    value_normalized: str | None = Field(default=None, alias="valueNormalized", max_length=120)
    normalized_unit: str | None = Field(default=None, alias="normalizedUnit", max_length=24)
    availability: Literal["available", "unavailable"] = "available"
    confidence: Literal["high", "medium", "low"] = "high"
    evidence_ref: str = Field(alias="evidenceRef", min_length=3, max_length=240)

    model_config = {"populate_by_name": True}


class FixtureImportResult(BaseModel):
    source_key: str = Field(alias="sourceKey")
    configurations_imported: int = Field(alias="configurationsImported")
    specifications_imported: int = Field(alias="specificationsImported")

    model_config = {"populate_by_name": True}


class VehicleCreateRequest(BaseModel):
    configuration_id: str | None = Field(default=None, alias="configurationId")
    organization_id: str | None = Field(default=None, alias="organizationId")
    manufacture_year: int = Field(alias="manufactureYear", ge=1950, le=2028)
    model_year: int = Field(alias="modelYear", ge=1950, le=2029)
    origin_market_code: MarketCode = Field(alias="originMarketCode")
    sale_country_code: CountryCode = Field(alias="saleCountryCode")
    steering_position: SteeringPosition = Field(alias="steeringPosition")
    steering_conversion_status: SteeringConversionStatus = Field(alias="steeringConversionStatus")
    exterior_color: str | None = Field(default=None, alias="exteriorColor", max_length=60)
    interior_color: str | None = Field(default=None, alias="interiorColor", max_length=60)
    current_odometer_km: int = Field(alias="currentOdometerKm", ge=0, le=2_000_000)
    odometer_unit: Literal["km", "mi"] = Field(default="km", alias="odometerUnit")
    identifier_type: IdentifierType = Field(default="vin_iso17", alias="identifierType")
    identifier_value: str | None = Field(default=None, alias="identifierValue", max_length=32)

    @field_validator("identifier_value", mode="before")
    @classmethod
    def normalize_optional_identifier(cls, value: object) -> str | None:
        if value is None:
            return None
        if isinstance(value, str):
            cleaned = value.strip()
            if not cleaned:
                return None
            if len(cleaned) < 6:
                raise ValueError("identifierValue must have at least 6 characters")
            return cleaned
        raise ValueError("identifierValue must be a string or null")

    model_config = {"populate_by_name": True}


class VehicleIdentifierUpdateRequest(BaseModel):
    identifier_type: IdentifierType = Field(alias="identifierType")
    identifier_value: str = Field(alias="identifierValue", min_length=6, max_length=32)

    model_config = {"populate_by_name": True}


class VehicleRead(BaseModel):
    id: str
    configuration_id: str | None = Field(default=None, alias="configurationId")
    configuration_summary: str | None = Field(default=None, alias="configurationSummary")
    owner_user_id: str = Field(alias="ownerUserId")
    organization_id: str | None = Field(default=None, alias="organizationId")
    manufacture_year: int = Field(alias="manufactureYear")
    model_year: int = Field(alias="modelYear")
    origin_market_code: MarketCode = Field(alias="originMarketCode")
    sale_country_code: CountryCode = Field(alias="saleCountryCode")
    steering_position: SteeringPosition = Field(alias="steeringPosition")
    steering_conversion_status: SteeringConversionStatus = Field(alias="steeringConversionStatus")
    exterior_color: str | None = Field(default=None, alias="exteriorColor")
    interior_color: str | None = Field(default=None, alias="interiorColor")
    current_odometer_km: int | None = Field(default=None, alias="currentOdometerKm")
    odometer_unit: Literal["km", "mi"] = Field(default="km", alias="odometerUnit")
    identifier_type: IdentifierType | None = Field(default=None, alias="identifierType")
    masked_identifier: str = Field(alias="maskedIdentifier")
    has_identifier: bool = Field(default=True, alias="hasIdentifier")
    is_iso_standard: bool = Field(alias="isIsoStandard")
    validation_status: str = Field(alias="validationStatus")
    status: str
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}
