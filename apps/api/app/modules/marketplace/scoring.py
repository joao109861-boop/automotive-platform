"""Motores determinísticos de Vehicle Match Score e TCO (Etapa 06)."""

from __future__ import annotations

from dataclasses import dataclass

from app.modules.marketplace.schemas import (
    MatchScoreRead,
    TcoCalculationRead,
    TcoCalculationRequest,
)

MATCH_DISCLAIMER = (
    "Pontuação calculada exclusivamente por critérios explícitos e cobertura de dados "
    "técnicos; não mede nem garante qualidade mecânica da unidade."
)

TCO_DISCLAIMER = (
    "Estimativa informativa de TCO com premissas editáveis. O preço de aquisição do "
    "veículo não é somado à depreciação para evitar contagem duplicada de custo."
)


@dataclass(frozen=True)
class MatchCriteria:
    country_code: str | None = None
    currency_code: str | None = None
    max_amount_minor: int | None = None
    body_style: str | None = None
    fuel_type: str | None = None
    transmission_type: str | None = None
    drivetrain: str | None = None
    accepts_exchange: bool | None = None


def calculate_vehicle_match_score(
    *,
    country_code: str,
    currency_code: str,
    amount_minor: int,
    body_style: str | None,
    fuel_type: str | None,
    transmission_type: str | None,
    drivetrain: str | None,
    accepts_exchange: bool,
    has_configuration: bool,
    odometer_km: int | None,
    criteria: MatchCriteria,
) -> MatchScoreRead:
    """Avalia filtros eliminatórios e gera score transparente 0..100."""
    elimination_reasons: list[str] = []
    positive: list[str] = []
    negative: list[str] = []
    unavailable: list[str] = []

    if criteria.country_code and country_code != criteria.country_code:
        elimination_reasons.append(f"País diferente do exigido ({country_code}).")
    if criteria.accepts_exchange is True and not accepts_exchange:
        elimination_reasons.append("Anúncio não aceita permuta.")
    if criteria.body_style and body_style and body_style != criteria.body_style:
        elimination_reasons.append(f"Carroceria ({body_style}) diverge de {criteria.body_style}.")
    if criteria.drivetrain and drivetrain and drivetrain != criteria.drivetrain:
        elimination_reasons.append(f"Tração ({drivetrain}) diverge de {criteria.drivetrain}.")
    if (
        criteria.max_amount_minor is not None
        and (criteria.currency_code is None or criteria.currency_code == currency_code)
        and amount_minor > criteria.max_amount_minor
    ):
        elimination_reasons.append("Valor acima do orçamento máximo definido.")

    eligible = len(elimination_reasons) == 0

    points = 0
    # 1. Orçamento (30 pts)
    if criteria.max_amount_minor is not None:
        if criteria.currency_code and criteria.currency_code != currency_code:
            negative.append(f"Moeda diferente da buscada ({currency_code}).")
            points += 10
        elif amount_minor <= criteria.max_amount_minor:
            points += 30
            positive.append("Dentro do teto de orçamento informado.")
        else:
            negative.append("Acima do teto de orçamento.")
    else:
        points += 20
        positive.append(f"Preço informado na moeda original ({currency_code}).")

    # 2. Carroceria & Tração (25 pts)
    if criteria.body_style:
        if body_style == criteria.body_style:
            points += 25
            positive.append(f"Carroceria compatível ({body_style}).")
        elif body_style is None:
            unavailable.append("Carroceria não vinculada ao catálogo técnico.")
            points += 10
    else:
        points += 20

    # 3. Trem de força (combustível / transmissão) (25 pts)
    if criteria.fuel_type:
        if fuel_type and criteria.fuel_type in fuel_type:
            points += 15
            positive.append(f"Motorização compatível ({fuel_type}).")
        elif fuel_type is None:
            unavailable.append("Combustível indisponível no catálogo.")
        else:
            negative.append(f"Combustível ({fuel_type}) diverge do desejado.")
    else:
        points += 12

    if criteria.transmission_type:
        desired = criteria.transmission_type
        is_auto = transmission_type in ("automatic", "cvt", "ecvt", "dht", "dct")
        if (desired == "automatic" and is_auto) or (desired == transmission_type):
            points += 10
            positive.append(f"Transmissão compatível ({transmission_type}).")
        elif transmission_type is None:
            unavailable.append("Transmissão indisponível.")
        else:
            negative.append(f"Transmissão ({transmission_type}) diverge.")
    else:
        points += 10

    # 4. Transparência e cobertura técnica (20 pts)
    coverage_checks = [
        has_configuration,
        body_style is not None,
        fuel_type is not None,
        transmission_type is not None,
        odometer_km is not None,
    ]
    data_coverage_pct = int(
        round((sum(1 for ok in coverage_checks if ok) / len(coverage_checks)) * 100)
    )
    if has_configuration:
        points += 12
        positive.append("Vinculado à ficha técnica do Vehicle Master.")
    else:
        unavailable.append("Sem configuração do catálogo técnico vinculada.")
    if odometer_km is not None:
        points += 8
        positive.append(f"Hodômetro declarado ({odometer_km} km).")
    else:
        unavailable.append("Quilometragem não informada.")

    if not eligible:
        points = min(points, 35)

    return MatchScoreRead(
        eligible=eligible,
        score=min(100, max(0, points)),
        dataCoveragePct=data_coverage_pct,
        positivePoints=positive,
        negativePoints=negative,
        unavailablePoints=unavailable,
        eliminationReasons=elimination_reasons,
        disclaimer=MATCH_DISCLAIMER,
    )


def calculate_tco(payload: TcoCalculationRequest) -> TcoCalculationRead:
    """Calcula TCO em unidade monetária mínima sem somar compra + depreciação."""
    years = payload.horizon_months / 12.0
    missing_inputs: list[str] = []

    if payload.consumption_kml_x10 and payload.consumption_kml_x10 > 0:
        kml = payload.consumption_kml_x10 / 10.0
        total_km = payload.monthly_km * payload.horizon_months
        liters = total_km / kml
        fuel_cost = int(round(liters * payload.fuel_price_minor_per_liter))
    else:
        fuel_cost = 0
        missing_inputs.append("consumption_kml (consumo não informado; combustível zerado)")

    maintenance_cost = int(round(payload.annual_maintenance_minor * years))

    if payload.annual_insurance_minor is not None:
        insurance_cost = int(round(payload.annual_insurance_minor * years))
    else:
        insurance_cost = 0
        missing_inputs.append(
            "annual_insurance_minor (seguro não informado; estimado separadamente)"
        )

    tax_cost = int(round(payload.amount_minor * (payload.annual_tax_rate_bps / 10000.0) * years))
    depreciation_cost = int(
        round(payload.amount_minor * (payload.annual_depreciation_bps / 10000.0) * years)
    )

    total_cost = fuel_cost + maintenance_cost + insurance_cost + tax_cost + depreciation_cost
    monthly_avg = int(round(total_cost / max(1, payload.horizon_months)))

    assumptions = [
        f"Horizonte: {payload.horizon_months} meses · {payload.monthly_km} km/mês",
        f"Combustível: {payload.fuel_price_minor_per_liter} un. mín./L",
        f"Impostos/IPVA estimados: {payload.annual_tax_rate_bps / 100:.2f}% a.a.",
        f"Depreciação estimada: {payload.annual_depreciation_bps / 100:.2f}% a.a.",
    ]

    return TcoCalculationRead(
        currencyCode=payload.currency_code,
        horizonMonths=payload.horizon_months,
        acquisitionReferenceMinor=payload.amount_minor,
        fuelCostMinor=fuel_cost,
        maintenanceCostMinor=maintenance_cost,
        insuranceCostMinor=insurance_cost,
        taxCostMinor=tax_cost,
        depreciationCostMinor=depreciation_cost,
        totalOwnershipCostMinor=total_cost,
        monthlyAverageMinor=monthly_avg,
        excludesPurchasePriceFromSum=True,
        assumptions=assumptions,
        missingInputs=missing_inputs,
        disclaimer=TCO_DISCLAIMER,
    )
