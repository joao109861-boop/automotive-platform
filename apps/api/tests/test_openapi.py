"""Validação do contrato OpenAPI exposto pelo FastAPI."""

from fastapi.testclient import TestClient

from app.main import app


def test_openapi_schema_contains_v1_foundation_routes() -> None:
    with TestClient(app) as client:
        res = client.get("/openapi.json")

    assert res.status_code == 200
    schema = res.json()
    paths = schema.get("paths", {})
    for expected_path in (
        "/api/v1/health",
        "/api/v1/health/db",
        "/api/v1/foundation/batches",
        "/api/v1/foundation/records",
        "/api/v1/foundation/batches/{batch_id}",
        "/api/v1/foundation/rollback-probe",
        "/api/v1/auth/jwks-check",
    ):
        assert expected_path in paths
