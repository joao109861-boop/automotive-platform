"""Entrypoint principal do FastAPI (`app.main:app`)."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import router as v1_router
from app.core.config import get_settings
from app.core.logging import configure_logging, correlation_id_ctx

logger = configure_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    settings = get_settings()
    logger.info(
        "FastAPI application started",
        extra={
            "extra_data": {
                "service": settings.app_name,
                "environment": settings.app_env,
                "database_mode": settings.database_mode,
            }
        },
    )
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    docs_enabled = settings.app_env != "production"

    application = FastAPI(
        title="Automotive Platform API",
        version=settings.app_version,
        description="API REST /api/v1 da Plataforma Automotiva Inteligente",
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Correlation-ID"],
    )

    @application.middleware("http")
    async def attach_correlation_id(request: Request, call_next: object) -> Response:
        correlation_id = request.headers.get("X-Correlation-ID") or str(uuid4())
        token = correlation_id_ctx.set(correlation_id)
        try:
            response = await call_next(request)  # type: ignore[operator]
        finally:
            correlation_id_ctx.reset(token)
        response.headers["X-Correlation-ID"] = correlation_id
        return response

    application.include_router(v1_router)
    return application


app = create_app()
