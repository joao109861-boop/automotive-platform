"""Normalização determinística de unidades técnicas e validação/mascaramento de VIN/chassi."""

import hashlib
import re
from dataclasses import dataclass

VIN_ISO17_PATTERN = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")
CHASSIS_JDM_PATTERN = re.compile(r"^[A-Z0-9]{2,8}-[A-Z0-9]{4,10}$")
CHASSIS_NON_STANDARD_PATTERN = re.compile(r"^[A-Z0-9-]{6,20}$")


class IdentifierValidationError(ValueError):
    """Lançada quando VIN ou número de chassi não atende ao formato informado."""


@dataclass(frozen=True)
class ValidatedIdentifier:
    identifier_type: str
    normalized_hash: str
    masked_value: str
    is_iso_standard: bool
    validation_status: str


def normalize_power_kw_and_hp(value: float, unit: str) -> tuple[int, int]:
    """Converte potência (kW, hp ou cv) para (kW * 10, hp inteiro)."""
    u = unit.strip().lower()
    if value < 0:
        raise ValueError("Power cannot be negative")
    if u == "kw":
        kw = value
        hp = value / 0.745699872
    elif u == "hp":
        hp = value
        kw = value * 0.745699872
    elif u == "cv":
        hp = value * 0.98632007
        kw = value * 0.73549875
    else:
        raise ValueError(f"Unsupported power unit: {unit}")
    return round(kw * 10), round(hp)


def normalize_torque_nm(value: float, unit: str) -> int:
    """Converte torque (Nm, kgfm ou lbft) para Nm inteiro."""
    u = unit.strip().lower()
    if value < 0:
        raise ValueError("Torque cannot be negative")
    if u == "nm":
        return round(value)
    if u == "kgfm":
        return round(value * 9.80665)
    if u == "lbft":
        return round(value * 1.35581795)
    raise ValueError(f"Unsupported torque unit: {unit}")


def normalize_consumption_kml_x10(value: float, unit: str) -> int:
    """Converte consumo (km/L, L/100km ou mpg_us) para km/L * 10."""
    u = unit.strip().lower()
    if value <= 0:
        raise ValueError("Consumption must be positive")
    if u == "km/l":
        kml = value
    elif u == "l/100km":
        kml = 100.0 / value
    elif u == "mpg_us":
        kml = value * 0.425143707
    else:
        raise ValueError(f"Unsupported consumption unit: {unit}")
    return round(kml * 10)


def normalize_length_mm(value: float, unit: str) -> int:
    """Converte comprimento (mm, cm ou in) para milímetros inteiros."""
    u = unit.strip().lower()
    if value < 0:
        raise ValueError("Length cannot be negative")
    if u == "mm":
        return round(value)
    if u == "cm":
        return round(value * 10)
    if u == "in":
        return round(value * 25.4)
    raise ValueError(f"Unsupported length unit: {unit}")


def normalize_weight_kg(value: float, unit: str) -> int:
    """Converte massa (kg ou lb) para quilogramas inteiros."""
    u = unit.strip().lower()
    if value < 0:
        raise ValueError("Weight cannot be negative")
    if u == "kg":
        return round(value)
    if u == "lb":
        return round(value * 0.45359237)
    raise ValueError(f"Unsupported weight unit: {unit}")


def validate_and_mask_identifier(raw_value: str, identifier_type: str) -> ValidatedIdentifier:
    """Valida VIN ISO-17 ou chassi não padronizado legítimo e gera hash + máscara."""
    cleaned = re.sub(r"\s+", "", raw_value.strip().upper())

    if identifier_type == "vin_iso17":
        compact = cleaned.replace("-", "")
        if not VIN_ISO17_PATTERN.match(compact):
            raise IdentifierValidationError(
                "VIN ISO-17 must have 17 alphanumeric characters excluding I, O, and Q"
            )
        masked = f"{compact[:3]}{'*' * 10}{compact[-4:]}"
        digest = hashlib.sha256(compact.encode("utf-8")).hexdigest()
        return ValidatedIdentifier(
            identifier_type=identifier_type,
            normalized_hash=digest,
            masked_value=masked,
            is_iso_standard=True,
            validation_status="valid_iso17",
        )

    if identifier_type == "chassis_jdm":
        if not CHASSIS_JDM_PATTERN.match(cleaned):
            raise IdentifierValidationError(
                "JDM chassis must follow PREFIX-SERIAL format (e.g., NZE161-7012345)"
            )
        prefix, serial = cleaned.split("-", 1)
        masked = f"{prefix}-****{serial[-3:]}"
        digest = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()
        return ValidatedIdentifier(
            identifier_type=identifier_type,
            normalized_hash=digest,
            masked_value=masked,
            is_iso_standard=False,
            validation_status="valid_non_standard",
        )

    if identifier_type == "chassis_non_standard":
        if not CHASSIS_NON_STANDARD_PATTERN.match(cleaned):
            raise IdentifierValidationError(
                "Non-standard chassis must contain 6 to 20 alphanumeric/hyphen characters"
            )
        masked = f"{cleaned[:3]}****{cleaned[-3:]}"
        digest = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()
        return ValidatedIdentifier(
            identifier_type=identifier_type,
            normalized_hash=digest,
            masked_value=masked,
            is_iso_standard=False,
            validation_status="valid_non_standard",
        )

    raise IdentifierValidationError(f"Unsupported identifier type: {identifier_type}")
