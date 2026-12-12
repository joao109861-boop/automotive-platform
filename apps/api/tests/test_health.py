"""Testes de healthcheck e correlation ID do FastAPI."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app


def test_health_endpoint_returns_expected_flags(tmp_path: Path) -> None:
    db_file = tmp_path / "health.db"
    test_settings = Settings(
        TURSO_DATABASE_URL=f"file:{db_file.as_posix()}",
        AI_PAID_CALLS_ENABLED=False,
        NOTIFICATIONS_TEST_MODE=True,
        PAYMENTS_TEST_MODE=True,
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: test_settings

    with TestClient(app) as client:
        response = client.get("/api/v1/health", headers={"X-Correlation-ID": "corr-health-001"})

    assert response.status_code == 200
    assert response.headers["X-Correlation-ID"] == "corr-health-001"
    data = response.json()
    assert data["status"] == "ok"
    assert data["databaseMode"] == "local-libsql"
    assert data["flags"]["aiPaidCallsEnabled"] is False
    assert data["flags"]["notificationsTestMode"] is True
    assert data["flags"]["paymentsTestMode"] is True
