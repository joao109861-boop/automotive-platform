"""Endurecimento de configuração na Vercel: loopback de `.env.example` não pode vazar."""

import pytest

from app.core.config import DEFAULT_VERCEL_WEB_URL, Settings, is_loopback_url


def test_loopback_detection() -> None:
    assert is_loopback_url("http://localhost:3000")
    assert is_loopback_url("http://127.0.0.1:8000/api")
    assert not is_loopback_url("https://automotive-platform-web.vercel.app")


def test_local_runtime_keeps_configured_values(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VERCEL", raising=False)
    settings = Settings(APP_ENV="development", AUTH_ISSUER="http://localhost:3000")
    assert settings.app_env == "development"
    assert settings.auth_issuer == "http://localhost:3000"


def test_vercel_runtime_replaces_loopback_and_development(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("VERCEL", "1")
    settings = Settings(
        APP_ENV="development",
        AUTH_ISSUER="http://localhost:3000",
        AUTH_JWKS_URL="http://localhost:3000/api/auth/jwks",
        CORS_ORIGINS="http://localhost:3000,http://127.0.0.1:3000",
    )
    assert settings.app_env == "staging"
    assert settings.auth_issuer == DEFAULT_VERCEL_WEB_URL
    assert settings.auth_jwks_url == f"{DEFAULT_VERCEL_WEB_URL}/api/auth/jwks"
    assert settings.cors_origins == [DEFAULT_VERCEL_WEB_URL]


def test_vercel_runtime_respects_explicit_public_values(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL", "1")
    settings = Settings(
        APP_ENV="staging",
        AUTH_ISSUER="https://custom-web.vercel.app/",
        AUTH_JWKS_URL="https://custom-web.vercel.app/api/auth/jwks",
        CORS_ORIGINS="https://custom-web.vercel.app",
    )
    assert settings.auth_issuer == "https://custom-web.vercel.app"
    assert settings.cors_origins == ["https://custom-web.vercel.app"]
