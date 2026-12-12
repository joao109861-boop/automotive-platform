"""Schemas Pydantic da prova técnica Drizzle <-> libSQL <-> FastAPI."""

from typing import Literal

from pydantic import BaseModel, Field

CountryCode = Literal["BR", "PY"]
CurrencyCode = Literal["BRL", "PYG", "USD"]


class FoundationBatchCreate(BaseModel):
    label: str = Field(min_length=2, max_length=120)
    country_code: CountryCode = Field(alias="countryCode")

    model_config = {"populate_by_name": True}


class FoundationBatchRead(BaseModel):
    id: str
    label: str
    country_code: CountryCode = Field(alias="countryCode")
    created_at: str = Field(alias="createdAt")

    model_config = {"populate_by_name": True}


class FoundationRecordCreate(BaseModel):
    batch_id: str = Field(alias="batchId", min_length=32, max_length=64)
    amount_minor: int = Field(alias="amountMinor", ge=0)
    currency_code: CurrencyCode = Field(alias="currencyCode")
    fx_rate_micros: int | None = Field(default=None, alias="fxRateMicros", gt=0)
    fx_quoted_at: str | None = Field(default=None, alias="fxQuotedAt")
    source_writer: str = Field(
        default="fastapi-python",
        alias="sourceWriter",
        min_length=2,
        max_length=40,
    )

    model_config = {"populate_by_name": True}


class FoundationRecordRead(BaseModel):
    id: str
    batch_id: str = Field(alias="batchId")
    amount_minor: int = Field(alias="amountMinor")
    currency_code: CurrencyCode = Field(alias="currencyCode")
    fx_rate_micros: int | None = Field(default=None, alias="fxRateMicros")
    fx_quoted_at: str | None = Field(default=None, alias="fxQuotedAt")
    recorded_at: str = Field(alias="recordedAt")
    source_writer: str = Field(alias="sourceWriter")

    model_config = {"populate_by_name": True}


class FoundationBatchWithRecords(BaseModel):
    batch: FoundationBatchRead
    records: list[FoundationRecordRead]


class RollbackProbeResult(BaseModel):
    rolled_back: bool = Field(alias="rolledBack")
    persisted_rows_after_rollback: int = Field(alias="persistedRowsAfterRollback")

    model_config = {"populate_by_name": True}


class JwksCheckResponse(BaseModel):
    authenticated: bool
    subject: str
    issuer: str
    audience: str | list[str]
