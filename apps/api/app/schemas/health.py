"""Schemas Pydantic de saúde da plataforma."""

from typing import Literal

from pydantic import BaseModel, Field


class OperationalFlags(BaseModel):
    ai_paid_calls_enabled: bool = Field(alias="aiPaidCallsEnabled")
    notifications_test_mode: bool = Field(alias="notificationsTestMode")
    payments_test_mode: bool = Field(alias="paymentsTestMode")

    model_config = {"populate_by_name": True}


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    version: str
    environment: str
    timestamp_utc: str = Field(alias="timestampUtc")
    database_mode: Literal["local-libsql", "remote-turso"] = Field(alias="databaseMode")
    flags: OperationalFlags

    model_config = {"populate_by_name": True}


class DatabaseHealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    database_mode: Literal["local-libsql", "remote-turso"] = Field(alias="databaseMode")
    foreign_keys_enabled: bool = Field(alias="foreignKeysEnabled")
    drizzle_tables_ready: bool = Field(alias="drizzleTablesReady")
    probe_tables_found: list[str] = Field(alias="probeTablesFound")
    timestamp_utc: str = Field(alias="timestampUtc")

    model_config = {"populate_by_name": True}
