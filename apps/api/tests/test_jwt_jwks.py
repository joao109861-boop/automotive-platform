"""Testes de validação stateless JWT/JWKS com chaves efêmeras offline."""

import json
from datetime import UTC, datetime, timedelta

import jwt
from cryptography.hazmat.primitives.asymmetric import ed25519
from fastapi.testclient import TestClient
from jwt.algorithms import OKPAlgorithm

from app.core.security import JWKSJwtVerifier, get_jwt_verifier
from app.main import create_app


def _build_ephemeral_eddsa_material() -> tuple[ed25519.Ed25519PrivateKey, dict]:
    private_key = ed25519.Ed25519PrivateKey.generate()
    public_jwk = json.loads(OKPAlgorithm.to_jwk(private_key.public_key()))
    public_jwk["kid"] = "test-eddsa-key-1"
    public_jwk["alg"] = "EdDSA"
    public_jwk["use"] = "sig"
    return private_key, {"keys": [public_jwk]}


def test_jwks_jwt_verification_rules() -> None:
    private_key, jwks_doc = _build_ephemeral_eddsa_material()
    verifier = JWKSJwtVerifier(
        issuer="http://localhost:3000",
        audience="automotive-platform-api",
        static_jwks=jwks_doc,
    )

    app = create_app()
    app.dependency_overrides[get_jwt_verifier] = lambda: verifier

    now = datetime.now(UTC)
    valid_token = jwt.encode(
        {
            "sub": "user-123",
            "iss": "http://localhost:3000",
            "aud": "automotive-platform-api",
            "exp": now + timedelta(minutes=10),
        },
        private_key,
        algorithm="EdDSA",
        headers={"kid": "test-eddsa-key-1"},
    )
    expired_token = jwt.encode(
        {
            "sub": "user-123",
            "iss": "http://localhost:3000",
            "aud": "automotive-platform-api",
            "exp": now - timedelta(minutes=5),
        },
        private_key,
        algorithm="EdDSA",
        headers={"kid": "test-eddsa-key-1"},
    )
    wrong_aud_token = jwt.encode(
        {
            "sub": "user-123",
            "iss": "http://localhost:3000",
            "aud": "wrong-audience",
            "exp": now + timedelta(minutes=10),
        },
        private_key,
        algorithm="EdDSA",
        headers={"kid": "test-eddsa-key-1"},
    )
    hs256_token = jwt.encode(
        {
            "sub": "user-123",
            "iss": "http://localhost:3000",
            "aud": "automotive-platform-api",
            "exp": now + timedelta(minutes=10),
        },
        "symmetric-secret-must-be-rejected",
        algorithm="HS256",
    )

    with TestClient(app) as client:
        assert client.get("/api/v1/auth/jwks-check").status_code == 401

        ok_res = client.get(
            "/api/v1/auth/jwks-check",
            headers={"Authorization": f"Bearer {valid_token}"},
        )
        assert ok_res.status_code == 200
        assert ok_res.json()["subject"] == "user-123"

        for rejected in (expired_token, wrong_aud_token, hs256_token, "not.a.jwt"):
            bad_res = client.get(
                "/api/v1/auth/jwks-check",
                headers={"Authorization": f"Bearer {rejected}"},
            )
            assert bad_res.status_code == 401
