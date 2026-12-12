"""Validação stateless de JWT via JWKS emitido pelo Better Auth (Node.js)."""

import time
from dataclasses import dataclass
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError, PyJWK, PyJWKClient

from app.core.config import Settings, get_settings
from app.core.database import get_db_connection

ALLOWED_JWT_ALGORITHMS = ["EdDSA", "RS256", "ES256"]
bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedSubject:
    subject: str
    issuer: str
    audience: str | list[str]
    claims: dict[str, Any]


class JWKSJwtVerifier:
    """Validador JWT com allowlist estrita de algoritmos e verificação de issuer/audience."""

    def __init__(
        self,
        *,
        issuer: str,
        audience: str,
        jwks_url: str | None = None,
        static_jwks: dict[str, Any] | None = None,
    ) -> None:
        self.issuer = issuer
        self.audience = audience
        self.jwks_url = jwks_url
        self.static_jwks = static_jwks
        self._jwk_client = PyJWKClient(jwks_url) if jwks_url and static_jwks is None else None

    def _resolve_signing_key(self, token: str) -> Any:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg")
        if alg not in ALLOWED_JWT_ALGORITHMS:
            raise InvalidTokenError(f"Unsupported JWT algorithm: {alg}")

        kid = header.get("kid")
        if self.static_jwks is not None:
            keys = self.static_jwks.get("keys", [])
            for jwk_dict in keys:
                if kid is None or jwk_dict.get("kid") == kid:
                    return PyJWK.from_dict(jwk_dict).key
            raise InvalidTokenError("Matching JWK not found in static JWKS")

        if self._jwk_client is None:
            raise InvalidTokenError("JWKS client not configured")

        return self._jwk_client.get_signing_key_from_jwt(token).key

    def verify(self, token: str) -> AuthenticatedSubject:
        signing_key = self._resolve_signing_key(token)
        claims = jwt.decode(
            token,
            key=signing_key,
            algorithms=ALLOWED_JWT_ALGORITHMS,
            audience=self.audience,
            issuer=self.issuer,
            options={"require": ["exp", "iss", "aud", "sub"]},
        )
        return AuthenticatedSubject(
            subject=str(claims["sub"]),
            issuer=str(claims["iss"]),
            audience=claims["aud"],
            claims=claims,
        )


def get_jwt_verifier(settings: Annotated[Settings, Depends(get_settings)]) -> JWKSJwtVerifier:
    return JWKSJwtVerifier(
        issuer=settings.auth_issuer,
        audience=settings.auth_audience,
        jwks_url=settings.auth_jwks_url,
    )


def require_authenticated_subject(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    verifier: Annotated[JWKSJwtVerifier, Depends(get_jwt_verifier)],
) -> AuthenticatedSubject:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "missing_bearer_token",
                "message": "Authorization Bearer token required",
            },
        )

    try:
        return verifier.verify(credentials.credentials)
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "invalid_token", "message": str(exc)},
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "jwks_unavailable",
                "message": "Unable to fetch JWKS keys from auth service",
            },
        ) from exc


@dataclass(frozen=True)
class ActiveUserContext:
    user_id: str
    name: str
    email: str
    email_verified: bool
    subject: AuthenticatedSubject


def require_active_user(
    subject: Annotated[AuthenticatedSubject, Depends(require_authenticated_subject)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ActiveUserContext:
    """Valida usuário existente e sessão Better Auth ativa (garantindo revogação pós-logout)."""
    with get_db_connection(settings) as conn:
        user_row = conn.execute(
            "SELECT id, name, email, email_verified FROM user WHERE id = ?",
            (subject.subject,),
        ).fetchone()
        if user_row is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "user_not_found", "message": "Authenticated user no longer exists"},
            )

        if settings.auth_require_active_session:
            now_ms = int(time.time() * 1000)
            active_session = conn.execute(
                "SELECT id FROM session WHERE user_id = ? AND expires_at > ? LIMIT 1",
                (subject.subject, now_ms),
            ).fetchone()
            if active_session is None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={
                        "code": "session_revoked",
                        "message": "No active session found for token subject",
                    },
                )

    return ActiveUserContext(
        user_id=str(user_row[0]),
        name=str(user_row[1]),
        email=str(user_row[2]),
        email_verified=bool(user_row[3]),
        subject=subject,
    )


def get_optional_authenticated_subject(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    verifier: Annotated[JWKSJwtVerifier, Depends(get_jwt_verifier)],
) -> AuthenticatedSubject | None:
    """Retorna o subject autenticado quando Bearer JWT válido é enviado; caso contrário None."""
    if credentials is None or not credentials.credentials:
        return None
    try:
        return verifier.verify(credentials.credentials)
    except Exception:
        return None
