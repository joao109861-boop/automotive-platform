"""Normalização determinística de unidades técnicas e validação/proteção de VIN, chassi e placa."""

import hashlib
import hmac
import os
import re
from dataclasses import dataclass

from app.core.config import get_settings

VIN_ISO17_PATTERN = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")
CHASSIS_JDM_PATTERN = re.compile(r"^[A-Z0-9]{2,8}-[A-Z0-9]{4,10}$")
CHASSIS_NON_STANDARD_PATTERN = re.compile(r"^[A-Z0-9-]{6,20}$")

PLATE_BR_MERCOSUL_PATTERN = re.compile(r"^[A-Z]{3}[0-9][A-Z][0-9]{2}$")
PLATE_BR_LEGACY_PATTERN = re.compile(r"^[A-Z]{3}[0-9]{4}$")
PLATE_PY_MERCOSUL_PATTERN = re.compile(r"^[A-Z]{4}[0-9]{3}$")
PLATE_PY_LEGACY_PATTERN = re.compile(r"^[A-Z]{3}[0-9]{3}$")
PLATE_GENERIC_PATTERN = re.compile(r"^[A-Z0-9]{5,8}$")

_DEV_HMAC_FALLBACK = "automotive-platform-dev-only-vin-hmac-secret-v1"


class IdentifierValidationError(ValueError):
    """Lançada quando VIN, número de chassi ou placa não atende ao formato informado."""


@dataclass(frozen=True)
class ValidatedIdentifier:
    identifier_type: str
    normalized_hash: str
    hmac_digest: str
    hmac_key_version: int
    masked_value: str
    is_iso_standard: bool
    validation_status: str


@dataclass(frozen=True)
class ValidatedPlate:
    country_code: str
    hmac_digest: str
    hmac_key_version: int
    masked_value: str
    plate_format: str


def _resolve_hmac_secret() -> tuple[bytes, int]:
    """Obtém segredo HMAC versionado sem nunca logar ou expor seu valor."""
    settings = get_settings()
    raw = (
        settings.vin_hmac_secret.strip()
        or os.environ.get("VIN_HMAC_SECRET", "").strip()
        or os.environ.get("BETTER_AUTH_SECRET", "").strip()
        or _DEV_HMAC_FALLBACK
    )
    return raw.encode("utf-8"), max(1, int(settings.vin_hmac_key_version))


def compute_hmac_digest(namespace: str, canonical_value: str) -> tuple[str, int]:
    """Calcula HMAC-SHA-256 determinístico com namespace para VIN/chassi ou placa."""
    secret, version = _resolve_hmac_secret()
    message = f"{namespace}:{canonical_value}".encode()
    digest = hmac.new(secret, message, hashlib.sha256).hexdigest()
    return digest, version


def normalize_odometer_km(raw_value: int, unit: str) -> int:
    """Converte leitura de hodômetro (km ou mi) para quilômetros inteiros."""
    u = unit.strip().lower()
    if raw_value < 0:
        raise ValueError("Odometer reading cannot be negative")
    if u == "km":
        return int(raw_value)
    if u == "mi":
        return round(raw_value * 1.60934)
    raise ValueError(f"Unsupported odometer unit: {unit}")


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
    """Valida VIN ISO-17 ou chassi e gera SHA-256 legado + HMAC versionado + máscara."""
    cleaned = re.sub(r"\s+", "", raw_value.strip().upper())

    if identifier_type == "vin_iso17":
        compact = cleaned.replace("-", "")
        if not VIN_ISO17_PATTERN.match(compact):
            raise IdentifierValidationError(
                "VIN ISO-17 must have 17 alphanumeric characters excluding I, O, and Q"
            )
        masked = f"{compact[:3]}{'*' * 10}{compact[-4:]}"
        legacy_digest = hashlib.sha256(compact.encode("utf-8")).hexdigest()
        hmac_digest, key_version = compute_hmac_digest(identifier_type, compact)
        return ValidatedIdentifier(
            identifier_type=identifier_type,
            normalized_hash=legacy_digest,
            hmac_digest=hmac_digest,
            hmac_key_version=key_version,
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
        legacy_digest = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()
        hmac_digest, key_version = compute_hmac_digest(identifier_type, cleaned)
        return ValidatedIdentifier(
            identifier_type=identifier_type,
            normalized_hash=legacy_digest,
            hmac_digest=hmac_digest,
            hmac_key_version=key_version,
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
        legacy_digest = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()
        hmac_digest, key_version = compute_hmac_digest(identifier_type, cleaned)
        return ValidatedIdentifier(
            identifier_type=identifier_type,
            normalized_hash=legacy_digest,
            hmac_digest=hmac_digest,
            hmac_key_version=key_version,
            masked_value=masked,
            is_iso_standard=False,
            validation_status="valid_non_standard",
        )

    raise IdentifierValidationError(f"Unsupported identifier type: {identifier_type}")


def validate_and_mask_plate(raw_plate: str, country_code: str = "BR") -> ValidatedPlate:
    """Valida placa opcional (BR/PY) e retorna apenas HMAC versionado + valor mascarado."""
    cc = country_code.strip().upper() or "BR"
    compact = re.sub(r"[^A-Z0-9]", "", raw_plate.strip().upper())
    if not compact:
        raise IdentifierValidationError("Plate value is empty")

    if PLATE_BR_MERCOSUL_PATTERN.match(compact):
        fmt = "br_mercosul"
    elif PLATE_BR_LEGACY_PATTERN.match(compact):
        fmt = "br_legacy"
    elif PLATE_PY_MERCOSUL_PATTERN.match(compact):
        fmt = "py_mercosul"
    elif PLATE_PY_LEGACY_PATTERN.match(compact):
        fmt = "py_legacy"
    elif PLATE_GENERIC_PATTERN.match(compact):
        fmt = "generic_regional"
    else:
        raise IdentifierValidationError(
            "Invalid license plate format (use BR/PY Mercosul or legacy format, 5–8 chars)"
        )

    masked = f"{compact[:2]}***{compact[-2:]}"
    hmac_digest, key_version = compute_hmac_digest(f"plate:{cc}", compact)
    return ValidatedPlate(
        country_code=cc,
        hmac_digest=hmac_digest,
        hmac_key_version=key_version,
        masked_value=masked,
        plate_format=fmt,
    )
