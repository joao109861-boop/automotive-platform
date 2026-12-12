"""Configurações centrais e variáveis de ambiente validadas via Pydantic Settings."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_THIS_FILE = Path(__file__).resolve()
MONOREPO_ROOT = _THIS_FILE.parents[4] if len(_THIS_FILE.parents) > 4 else _THIS_FILE.parents[2]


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

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins_raw.split(",") if origin.strip()]

    @property
    def database_mode(self) -> str:
        return "local-libsql" if self.turso_database_url.startswith("file:") else "remote-turso"


@lru_cache
def get_settings() -> Settings:
    return Settings()
