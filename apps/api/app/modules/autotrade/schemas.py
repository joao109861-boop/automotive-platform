"""Contratos Pydantic do módulo AutoTrade Intelligence (Fase 6)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

AutoTradePurpose = Literal["resale", "personal_use", "trade_in", "consignment"]
AutoTradeVisibility = Literal["private", "organization"]
AutoTradeAccessMode = Literal["free_beta", "plan_included", "admin_override"]
AutoTradeVerdict = Literal["strong_buy", "viable", "caution", "reject"]
CurrencyCode = Literal["BRL", "PYG", "USD"]
IdentifierType = Literal["vin_iso17", "chassis_legacy", "license_plate"]


class AutoTradeEvaluateRequest(BaseModel):
    identifierValue: str | None = Field(default=None, max_length=40)
    identifierType: IdentifierType | None = None
    vehicleLabel: str | None = Field(default=None, max_length=160)
    purpose: AutoTradePurpose = "resale"
    currencyCode: CurrencyCode = "BRL"
    estimatedResaleMinor: int = Field(ge=0, le=100_000_000_000)
    acquisitionPriceMinor: int = Field(ge=0, le=100_000_000_000)
    preparationCostMinor: int = Field(default=0, ge=0, le=100_000_000_000)
    additionalExpensesMinor: int = Field(default=0, ge=0, le=100_000_000_000)
    expectedDaysToSell: int | None = Field(default=30, ge=1, le=730)
    organizationId: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=1000)
    saveEvaluation: bool = True
    visibility: AutoTradeVisibility = "private"


class AutoTradeEvaluationRead(BaseModel):
    id: str | None = None
    saved: bool = False
    accessMode: AutoTradeAccessMode = "free_beta"
    vehicleId: str | None = None
    reportId: str | None = None
    maskedIdentifier: str | None = None
    vehicleLabel: str
    purpose: AutoTradePurpose
    currencyCode: CurrencyCode
    estimatedResaleMinor: int
    acquisitionPriceMinor: int
    preparationCostMinor: int
    additionalExpensesMinor: int
    grossMarginMinor: int
    netOperationalMarginMinor: int
    grossMarginPct: float | None = None
    netMarginPct: float | None = None
    roiPct: float | None = None
    expectedDaysToSell: int | None = None
    buyerDemand15dCount: int = 0
    storeComparableCount: int = 0
    marketAvgMinor: int | None = None
    marketMedianMinor: int | None = None
    autoTrustScore: int | None = None
    autoTrustBand: str | None = None
    riskFlags: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    notes: str | None = None
    visibility: AutoTradeVisibility = "private"
    organizationId: str | None = None
    verdict: AutoTradeVerdict
    disclaimer: str
    createdAt: str


class AutoTradeDeleteRead(BaseModel):
    deleted: bool
    id: str
