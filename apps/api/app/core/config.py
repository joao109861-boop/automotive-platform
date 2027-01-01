"""Configurações centrais e variáveis de ambiente validadas via Pydantic Settings."""

import os
import re
from functools import lru_cache
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_THIS_FILE = Path(__file__).resolve()
MONOREPO_ROOT = _THIS_FILE.parents[4] if len(_THIS_FILE.parents) > 4 else _THIS_FILE.parents[2]

# Domínio público do Preview técnico da Web (sem segredos). Usado apenas na Vercel
# quando as variáveis ainda contêm valores de loopback copiados de `.env.example`.
DEFAULT_VERCEL_WEB_URL = "https://automotive-platform-web.vercel.app"
_LOOPBACK_RE = re.compile(
    r"^(https?://)?(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(/|$)", re.IGNORECASE
)


def is_loopback_url(value: str) -> bool:
    return bool(_LOOPBACK_RE.match(value.strip()))


def is_vercel_runtime() -> bool:
    return bool(os.environ.get("VERCEL", "").strip())


class Settings(BaseSettings):
    """Configurações do backend FastAPI carregadas do ambiente (sem segredos hardcoded)."""

    model_config = SettingsConfigDict(
        env_file=str(MONOREPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "automotive-platform-api"
    app_version: str = "0.1.0"
    app_env: str = Field(default="development", alias="APP_ENV")

    turso_database_url: str = Field(
        default="file:./.local/dev.db",
        alias="TURSO_DATABASE_URL",
    )
    turso_auth_token: str = Field(default="", alias="TURSO_AUTH_TOKEN")

    auth_issuer: str = Field(default="http://localhost:3000", alias="AUTH_ISSUER")
    auth_audience: str = Field(default="automotive-platform-api", alias="AUTH_AUDIENCE")
    auth_jwks_url: str = Field(
        default="http://localhost:3000/api/auth/jwks",
        alias="AUTH_JWKS_URL",
    )
    auth_require_active_session: bool = Field(
        default=True,
        alias="AUTH_REQUIRE_ACTIVE_SESSION",
    )

    cors_origins_raw: str = Field(
        default="http://localhost:3000,http://127.0.0.1:3000",
        alias="CORS_ORIGINS",
    )

    ai_paid_calls_enabled: bool = Field(default=False, alias="AI_PAID_CALLS_ENABLED")
    notifications_test_mode: bool = Field(default=True, alias="NOTIFICATIONS_TEST_MODE")
    payments_test_mode: bool = Field(default=True, alias="PAYMENTS_TEST_MODE")
    geoapify_api_key: str = Field(default="", alias="GEOAPIFY_API_KEY")

    # Identidade veicular protegida (HMAC-SHA-256 versionado) e flags AutoReport/AutoTrade
    vin_hmac_secret: str = Field(default="", alias="VIN_HMAC_SECRET")
    vin_hmac_key_version: int = Field(default=1, alias="VIN_HMAC_KEY_VERSION", ge=1)
    autoreport_paywall_enabled: bool = Field(default=False, alias="AUTOREPORT_PAYWALL_ENABLED")
    autotrade_paywall_enabled: bool = Field(default=False, alias="AUTOTRADE_PAYWALL_ENABLED")
    autoreport_ai_vision_enabled: bool = Field(default=False, alias="AUTOREPORT_AI_VISION_ENABLED")
    autoreport_max_vehicle_age_years: int = Field(
        default=10, alias="AUTOREPORT_MAX_VEHICLE_AGE_YEARS", ge=1, le=50
    )

    @model_validator(mode="after")
    def _harden_vercel_runtime(self) -> "Settings":
        """Na Vercel, ignora loopback/`development` herdados de `.env.example`."""
        if not is_vercel_runtime():
            return self

        if self.app_env.strip() in ("", "development", "test"):
            self.app_env = "staging"

        if not self.auth_issuer.strip() or is_loopback_url(self.auth_issuer):
            self.auth_issuer = DEFAULT_VERCEL_WEB_URL
        self.auth_issuer = self.auth_issuer.strip().rstrip("/")

        if not self.auth_jwks_url.strip() or is_loopback_url(self.auth_jwks_url):
            self.auth_jwks_url = f"{self.auth_issuer}/api/auth/jwks"

        public_origins = [
            origin.strip().rstrip("/")
            for origin in self.cors_origins_raw.split(",")
            if origin.strip() and not is_loopback_url(origin)
        ]
        if self.auth_issuer not in public_origins:
            public_origins.append(self.auth_issuer)
        self.cors_origins_raw = ",".join(public_origins)
        return self

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins_raw.split(",") if origin.strip()]

    @property
    def database_mode(self) -> str:
        return "local-libsql" if self.turso_database_url.startswith("file:") else "remote-turso"


@lru_cache
def get_settings() -> Settings:
    return Settings()
