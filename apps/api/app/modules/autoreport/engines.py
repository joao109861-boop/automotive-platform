"""Motores 100% determinísticos do AutoReport (Fase 5 — Telas Visuais 3 a 7).

Nenhum modelo externo ou OCR/Vision pago é invocado aqui (`AUTOREPORT_AI_VISION_ENABLED=false`).
Todos os cálculos são auditáveis, explicáveis e livres de acusações automáticas.
"""

from __future__ import annotations

from datetime import UTC, datetime
from statistics import median
from typing import Any

AUTOTRUST_FORMULA_VERSION = "autotrust-v1.0"
AUTOTRUST_WEIGHTS: dict[str, int] = {
    "identification": 20,
    "odometer": 25,
    "photography": 20,
    "maintenance": 20,
    "inspections": 15,
}

# Custos de referência determinísticos em centavos BRL (valores médios ilustrativos)
_BASE_COSTS_BRL_MINOR: dict[str, tuple[int, int, int]] = {
    "tires_set": (220000, 280000, 360000),
    "periodic_service": (95000, 120000, 160000),
    "brakes": (70000, 95000, 130000),
    "battery": (50000, 65000, 90000),
    "alignment": (18000, 25000, 35000),
    "body_touchup": (60000, 110000, 190000),
}
# Fator de conversão referencial para exibição em PYG quando país=PY (sem misturar moedas)
_BRL_TO_PYG_REF_FACTOR = 14


def _parse_iso_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    cleaned = str(value).strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(cleaned)
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)
    except ValueError:
        try:
            return datetime.strptime(cleaned[:10], "%Y-%m-%d").replace(tzinfo=UTC)
        except ValueError:
            return None


def _scale_cost_minor(
    low_brl: int, mid_brl: int, high_brl: int, currency_code: str
) -> tuple[int, int, int]:
    if currency_code == "PYG":
        return (
            round(low_brl * _BRL_TO_PYG_REF_FACTOR / 1000) * 1000,
            round(mid_brl * _BRL_TO_PYG_REF_FACTOR / 1000) * 1000,
            round(high_brl * _BRL_TO_PYG_REF_FACTOR / 1000) * 1000,
        )
    if currency_code == "USD":
        return (round(low_brl / 5.5), round(mid_brl / 5.5), round(high_brl / 5.5))
    return (low_brl, mid_brl, high_brl)


def analyze_odometer_timeline(odometer_records: list[dict[str, Any]]) -> dict[str, Any]:
    """Motor 3.1: analisa trajetória temporal e divergências sem acusar fraude."""
    ordered = sorted(
        odometer_records,
        key=lambda r: (str(r.get("recordedAt") or ""), int(r.get("readingKm") or 0)),
    )
    points: list[dict[str, Any]] = []
    divergences: list[dict[str, Any]] = []
    gaps: list[dict[str, Any]] = []
    annual_rates: list[float] = []

    prev_km: int | None = None
    prev_dt: datetime | None = None

    for rec in ordered:
        km = int(rec.get("readingKm") or 0)
        rec_at = str(rec.get("recordedAt") or "")
        dt = _parse_iso_dt(rec_at)
        delta_km: int | None = None
        delta_days: int | None = None
        annualized: int | None = None
        divergence_flag = bool(rec.get("rollbackReviewFlagged"))
        drop_km: int | None = None
        gap_flag = False
        status_label = "Consistente"

        if prev_km is not None:
            delta_km = km - prev_km
            if delta_km < 0:
                divergence_flag = True
                drop_km = abs(delta_km)
        if prev_dt is not None and dt is not None:
            delta_days = max(0, (dt - prev_dt).days)
            if delta_days > 540:
                gap_flag = True
                gaps.append(
                    {
                        "fromDate": prev_dt.strftime("%Y-%m-%d"),
                        "toDate": dt.strftime("%Y-%m-%d"),
                        "days": delta_days,
                    }
                )
            if delta_km is not None and delta_km >= 0 and delta_days >= 30:
                rate = (delta_km / delta_days) * 365.0
                if rate <= 120000:
                    annualized = round(rate)
                    annual_rates.append(rate)

        if divergence_flag:
            status_label = "Divergência a esclarecer"
            divergences.append(
                {
                    "recordedAt": rec_at[:10],
                    "previousKm": prev_km,
                    "readingKm": km,
                    "dropKm": drop_km,
                    "message": (
                        f"Redução de {drop_km:,} km detectada. Divergência a esclarecer.".replace(
                            ",", "."
                        )
                        if drop_km is not None
                        else "Leitura sinalizada para revisão. Divergência a esclarecer."
                    ),
                }
            )

        points.append(
            {
                "date": rec_at[:10],
                "recordedAt": rec_at,
                "readingKm": km,
                "rawValue": rec.get("rawValue"),
                "originalUnit": rec.get("originalUnit") or "km",
                "evidenceLevel": rec.get("evidenceLevel") or "declared",
                "sourceLabel": rec.get("sourceLabel") or "Registro",
                "deltaKm": delta_km,
                "deltaDays": delta_days,
                "annualizedKmPerYear": annualized,
                "divergenceFlag": divergence_flag,
                "dropKm": drop_km,
                "gapFlag": gap_flag,
                "statusLabel": status_label,
            }
        )
        prev_km = km
        prev_dt = dt

    if annual_rates:
        estimated_annual = max(3000, min(60000, round(sum(annual_rates) / len(annual_rates))))
        annual_source = "observed_interval"
    else:
        estimated_annual = 12000
        annual_source = "default_reference"

    latest_km = points[-1]["readingKm"] if points else None
    return {
        "points": points,
        "divergences": divergences,
        "gaps": gaps,
        "hasDivergence": len(divergences) > 0,
        "latestKm": latest_km,
        "estimatedAnnualKm": estimated_annual,
        "estimatedAnnualSource": annual_source,
        "notice": (
            "Não interpolamos períodos sem leitura. Eventuais reduções são exibidas "
            "como 'Divergência a esclarecer', nunca como afirmação de fraude."
        ),
    }


def compute_autotrust_score(
    *,
    vehicle_summary: dict[str, Any],
    odometer_analysis: dict[str, Any],
    photos: list[dict[str, Any]],
    damages: list[dict[str, Any]],
    maints: list[dict[str, Any]],
    docs: list[dict[str, Any]],
    inspections: list[dict[str, Any]],
) -> dict[str, Any]:
    """Motor 7: AutoTrust Score 0–100 explicável (pesos 20/25/20/20/15)."""
    # 1. Identificação (20%)
    id_has_mask = bool(vehicle_summary.get("maskedIdentifier")) and (
        "pendente" not in str(vehicle_summary.get("maskedIdentifier") or "").lower()
    )
    id_has_years = bool(vehicle_summary.get("manufactureYear"))
    id_has_label = bool(vehicle_summary.get("vehicleLabel"))
    id_sub = 0
    if id_has_mask:
        id_sub += 60
    if id_has_years:
        id_sub += 20
    if id_has_label:
        id_sub += 20
    id_active = id_has_mask

    # 2. Quilometragem (25%)
    odo_points = odometer_analysis.get("points") or []
    odo_count = len(odo_points)
    odo_has_div = bool(odometer_analysis.get("hasDivergence"))
    odo_active = odo_count > 0
    if odo_count == 0:
        odo_sub = 0
    elif odo_count == 1:
        odo_sub = 55
    elif odo_count == 2:
        odo_sub = 80
    else:
        odo_sub = 95
    if odo_has_div:
        odo_sub = max(25, odo_sub - 35)
    documented_odo = any(
        p.get("evidenceLevel") in ("documented", "partner_verified") for p in odo_points
    )
    if documented_odo and odo_count > 0 and not odo_has_div:
        odo_sub = min(100, odo_sub + 5)

    # 3. Fotografia (20%) — não premia apenas volume, mas cobertura e anonimização
    distinct_steps = {
        str(p.get("captureStepCode") or "") for p in photos if p.get("captureStepCode")
    }
    photo_active = len(photos) > 0
    if not photos:
        photo_sub = 0
    else:
        step_score = min(80, len(distinct_steps) * 16)
        anon_bonus = 20 if all(p.get("plateAnonymized") for p in photos) else 10
        photo_sub = min(100, step_score + anon_bonus)
    # Reparo documentado NÃO pune o veículo (pode inclusive demonstrar transparência)
    repaired_documented = any(bool(d.get("isRepaired")) for d in damages)
    if repaired_documented and photo_active:
        photo_sub = min(100, photo_sub)

    # 4. Manutenção e comprovantes (20%)
    maint_active = (len(maints) + len(docs)) > 0
    if not maint_active:
        maint_sub = 0
    else:
        base_m = min(65, len(maints) * 30)
        doc_bonus = min(35, len(docs) * 20)
        maint_sub = min(100, base_m + doc_bonus)

    # 5. Inspeções técnicas (15%)
    insp_active = len(inspections) > 0
    if not insp_active:
        insp_sub = 0
    else:
        has_meas = any(bool(i.get("measurements")) for i in inspections)
        insp_sub = 95 if has_meas else 75

    active_dimensions = sum(
        1 for flag in (id_active, odo_active, photo_active, maint_active, insp_active) if flag
    )

    dimensions = [
        {
            "key": "identification",
            "label": "Identificação",
            "weight": AUTOTRUST_WEIGHTS["identification"],
            "subscore": id_sub,
            "hasData": id_active,
            "explanation": (
                "VIN/Chassi validado e atributos técnicos registrados."
                if id_active
                else "Identificação técnica pendente."
            ),
        },
        {
            "key": "odometer",
            "label": "Quilometragem",
            "weight": AUTOTRUST_WEIGHTS["odometer"],
            "subscore": odo_sub,
            "hasData": odo_active,
            "explanation": (
                "Há divergência de leitura a esclarecer."
                if odo_has_div
                else (
                    f"{odo_count} leitura(s) consistente(s) registrada(s)."
                    if odo_count > 0
                    else "Sem leituras de odômetro."
                )
            ),
        },
        {
            "key": "photography",
            "label": "Fotografia",
            "weight": AUTOTRUST_WEIGHTS["photography"],
            "subscore": photo_sub,
            "hasData": photo_active,
            "explanation": (
                f"{len(distinct_steps)} ângulo(s) coberto(s) com anonimização."
                if photo_active
                else "Sem registro fotográfico anonimizado."
            ),
        },
        {
            "key": "maintenance",
            "label": "Manutenção",
            "weight": AUTOTRUST_WEIGHTS["maintenance"],
            "subscore": maint_sub,
            "hasData": maint_active,
            "explanation": (
                f"{len(maints)} registro(s) e {len(docs)} comprovante(s) anexado(s)."
                if maint_active
                else "Sem registros de manutenção ou comprovantes."
            ),
        },
        {
            "key": "inspections",
            "label": "Inspeções",
            "weight": AUTOTRUST_WEIGHTS["inspections"],
            "subscore": insp_sub,
            "hasData": insp_active,
            "explanation": (
                f"{len(inspections)} inspeção(ões) técnica(s) registrada(s)."
                if insp_active
                else "Sem inspeções técnicas registradas."
            ),
        },
    ]

    if active_dimensions < 2:
        return {
            "status": "insufficient_data",
            "score": None,
            "band": "insufficient",
            "formulaVersion": AUTOTRUST_FORMULA_VERSION,
            "activeDimensions": active_dimensions,
            "totalDimensions": 5,
            "dimensions": dimensions,
            "disclaimer": (
                "Dados insuficientes para calcular um índice numérico confiável. "
                "O AutoTrust mede transparência informacional, não condição mecânica."
            ),
        }

    weighted = sum(d["weight"] * d["subscore"] for d in dimensions) / 100.0
    score = int(round(weighted))
    band = "high" if score >= 75 else ("partial" if score >= 45 else "low")
    return {
        "status": "calculated",
        "score": score,
        "band": band,
        "formulaVersion": AUTOTRUST_FORMULA_VERSION,
        "activeDimensions": active_dimensions,
        "totalDimensions": 5,
        "dimensions": dimensions,
        "disclaimer": (
            "O AutoTrust Score mede qualidade e transparência das informações disponíveis. "
            "Não indica que o veículo é mecanicamente seguro e não premia compra de planos "
            "ou ausência de reparos documentados."
        ),
    }


def estimate_post_purchase_costs(
    *,
    vehicle_summary: dict[str, Any],
    odometer_analysis: dict[str, Any],
    latest_snapshot: dict[str, Any] | None,
    damages: list[dict[str, Any]],
    maints: list[dict[str, Any]],
    reference_year: int | None = None,
) -> dict[str, Any]:
    """Motor 4: previsão de gastos 6 / 12 / 24 meses em moeda local."""
    ref_year = reference_year or datetime.now(UTC).year
    mfg_year = vehicle_summary.get("manufactureYear")
    latest_km = odometer_analysis.get("latestKm")
    sale_country = str(vehicle_summary.get("saleCountryCode") or "BR")
    currency = "PYG" if sale_country == "PY" else "BRL"

    missing_inputs: list[str] = []
    if not mfg_year:
        missing_inputs.append("Ano de fabricação")
    if latest_km is None:
        missing_inputs.append("Leitura atual de odômetro")

    if missing_inputs:
        return {
            "estimable": False,
            "currencyCode": currency,
            "annualKmUsed": odometer_analysis.get("estimatedAnnualKm") or 12000,
            "annualKmSource": odometer_analysis.get("estimatedAnnualSource") or "default_reference",
            "missingInputs": missing_inputs,
            "horizons": {},
            "disclaimer": (
                "Não foi possível estimar os custos com segurança devido à falta de dados básicos. "
                "Solicite uma inspeção física e orçamento em oficina especializada."
            ),
        }

    age_years = max(0, ref_year - int(mfg_year))
    annual_km = int(odometer_analysis.get("estimatedAnnualKm") or 12000)
    front_tires = str((latest_snapshot or {}).get("frontTiresCondition") or "")
    rear_tires = str((latest_snapshot or {}).get("rearTiresCondition") or "")
    tires_known = bool(front_tires or rear_tires)
    tires_urgent = front_tires in ("at_limit", "25_pct") or rear_tires in ("at_limit", "25_pct")
    tires_mid = front_tires == "50_pct" or rear_tires == "50_pct"

    has_recent_battery = any("bateria" in str(m.get("title") or "").lower() for m in maints)
    unrepaired_count = sum(1 for d in damages if not d.get("isRepaired"))

    def _build_horizon(months: int) -> dict[str, Any]:
        projected_km = round(annual_km * (months / 12.0))
        items: list[dict[str, Any]] = []

        def _add(
            key: str,
            label: str,
            cost_key: str,
            qty: int,
            urgency: str,
            confidence: str,
            basis: str,
        ) -> None:
            l_brl, m_brl, h_brl = _BASE_COSTS_BRL_MINOR[cost_key]
            low, mid, high = _scale_cost_minor(l_brl * qty, m_brl * qty, h_brl * qty, currency)
            items.append(
                {
                    "key": key,
                    "label": label,
                    "lowMinor": low,
                    "centralMinor": mid,
                    "highMinor": high,
                    "quantity": qty,
                    "urgency": urgency,
                    "confidence": confidence,
                    "basis": basis,
                }
            )

        # Pneus
        if tires_urgent:
            _add(
                "tires",
                "Troca de pneus (urgente)",
                "tires_set",
                1,
                "high",
                "high" if tires_known else "medium",
                "Estado informado dos pneus no limite ou com <=25% de vida útil.",
            )
        elif (tires_mid and months >= 12) or (not tires_known and months >= 24):
            _add(
                "tires",
                "Pneus (reposição programada)",
                "tires_set",
                1,
                "medium",
                "medium" if tires_known else "low",
                (
                    "Desgaste intermediário (50%) informado."
                    if tires_known
                    else "Estimativa preventiva sem medição direta de sulco."
                ),
            )

        # Revisão periódica
        svc_qty = max(1, round(max(projected_km, 1) / 10000.0)) if months >= 12 else (
            1 if projected_km >= 8000 else 0
        )
        if svc_qty > 0:
            _add(
                "periodic_service",
                "Revisão periódica",
                "periodic_service",
                svc_qty,
                "medium",
                "medium",
                f"Projeção de ~{projected_km:,} km em {months} meses (ciclo 10.000 km).".replace(
                    ",", "."
                ),
            )

        # Freios
        if (int(latest_km) + projected_km) >= 30000 and months >= 12:
            _add(
                "brakes",
                "Freios (pastilhas / fluido)",
                "brakes",
                1,
                "medium",
                "low",
                "Faixa de quilometragem compatível com inspeção/troca de pastilhas.",
            )

        # Bateria
        if age_years >= 3 and not has_recent_battery and months >= 12:
            _add(
                "battery",
                "Bateria (reposição preventiva)",
                "battery",
                1,
                "medium" if age_years >= 4 else "low",
                "low",
                f"Veículo com {age_years} anos de fabricação sem troca recente registrada.",
            )

        # Alinhamento e balanceamento
        _add(
            "alignment",
            "Alinhamento e balanceamento",
            "alignment",
            2 if months >= 24 else 1,
            "low",
            "medium",
            "Manutenção preventiva periódica recomendada.",
        )

        # Reparos estéticos não reparados
        if unrepaired_count > 0:
            _add(
                "body_touchup",
                "Avarias não reparadas",
                "body_touchup",
                unrepaired_count,
                "medium",
                "low",
                f"{unrepaired_count} avaria(s) marcada(s) como não reparada(s).",
            )

        total_low = sum(i["lowMinor"] for i in items)
        total_mid = sum(i["centralMinor"] for i in items)
        total_high = sum(i["highMinor"] for i in items)
        return {
            "months": months,
            "projectedKm": projected_km,
            "totalLowMinor": total_low,
            "totalCentralMinor": total_mid,
            "totalHighMinor": total_high,
            "items": items,
        }

    return {
        "estimable": True,
        "currencyCode": currency,
        "annualKmUsed": annual_km,
        "annualKmSource": odometer_analysis.get("estimatedAnnualSource") or "default_reference",
        "missingInputs": [],
        "horizons": {
            "6": _build_horizon(6),
            "12": _build_horizon(12),
            "24": _build_horizon(24),
        },
        "disclaimer": (
            "Estimativa referencial calculada por regras determinísticas. "
            "Não substitui inspeção presencial nem orçamento de oficina. "
            "Não é possível inferir vida útil real apenas por fotografia."
        ),
    }


def analyze_price_history_and_market(
    conn: Any,
    vehicle_id: str,
    price_history: list[dict[str, Any]],
    vehicle_summary: dict[str, Any],
) -> dict[str, Any]:
    """Motor 5: série temporal de preços (moeda única) + comparáveis reais do banco."""
    sale_country = str(vehicle_summary.get("saleCountryCode") or "BR")
    default_currency = "PYG" if sale_country == "PY" else "BRL"
    primary_currency = (
        str(price_history[-1].get("currencyCode") or default_currency)
        if price_history
        else default_currency
    )
    same_currency = [
        p for p in price_history if str(p.get("currencyCode") or "") == primary_currency
    ]
    same_currency.sort(key=lambda p: (str(p.get("effectiveAt") or ""), int(p.get("version") or 0)))

    series = [
        {
            "date": str(p.get("effectiveAt") or "")[:10],
            "amountMinor": int(p.get("amountMinor") or 0),
            "triggerEvent": p.get("triggerEvent") or "published",
            "status": p.get("status") or "published",
            "version": int(p.get("version") or 1),
        }
        for p in same_currency
    ]

    initial_minor = series[0]["amountMinor"] if series else None
    current_minor = series[-1]["amountMinor"] if series else None
    delta_minor = (
        current_minor - initial_minor
        if initial_minor is not None and current_minor is not None
        else None
    )
    delta_pct = (
        round((delta_minor / initial_minor) * 100.0, 2)
        if delta_minor is not None and initial_minor and initial_minor > 0
        else None
    )

    duration_days: int | None = None
    if same_currency:
        d_first = _parse_iso_dt(same_currency[0].get("effectiveAt"))
        d_now = datetime.now(UTC)
        if d_first is not None:
            duration_days = max(0, (d_now - d_first).days)

    # Comparáveis públicos reais no banco (exclui próprio veículo, mesma moeda e país)
    cfg_row = conn.execute(
        "SELECT configuration_id, model_year FROM vehicles WHERE id = ?",
        (vehicle_id,),
    ).fetchone()
    cfg_id = str(cfg_row[0]) if cfg_row and cfg_row[0] is not None else None
    model_year = int(cfg_row[1]) if cfg_row and cfg_row[1] is not None else None

    comp_rows = []
    methodology = "Anúncios públicos ativos comparáveis (preços pedidos, sem propostas privadas)."
    if cfg_id:
        comp_rows = conn.execute(
            """
            SELECT lp.amount_minor
            FROM listings l
            JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
            JOIN vehicles v ON v.id = l.vehicle_id
            WHERE l.status = 'published'
              AND l.vehicle_id != ?
              AND l.country_code = ?
              AND lp.currency_code = ?
              AND v.configuration_id = ?
            """,
            (vehicle_id, sale_country, primary_currency, cfg_id),
        ).fetchall()
        if comp_rows:
            methodology = (
                "Mesma configuração técnica, país e moeda (somente preços pedidos públicos)."
            )

    if not comp_rows and model_year is not None:
        comp_rows = conn.execute(
            """
            SELECT lp.amount_minor
            FROM listings l
            JOIN listing_prices lp ON lp.listing_id = l.id AND lp.is_current = 1
            JOIN vehicles v ON v.id = l.vehicle_id
            WHERE l.status = 'published'
              AND l.vehicle_id != ?
              AND l.country_code = ?
              AND lp.currency_code = ?
              AND v.model_year BETWEEN ? AND ?
            """,
            (vehicle_id, sale_country, primary_currency, model_year - 1, model_year + 1),
        ).fetchall()
        if comp_rows:
            methodology = (
                "Mesmo país, moeda e ano-modelo (±1 ano) — somente preços pedidos públicos."
            )

    comp_values = sorted(int(r[0]) for r in comp_rows if r[0] is not None and int(r[0]) > 0)
    if comp_values:
        market_comp = {
            "sampleSize": len(comp_values),
            "currencyCode": primary_currency,
            "minMinor": comp_values[0],
            "medianMinor": int(round(median(comp_values))),
            "avgMinor": int(round(sum(comp_values) / len(comp_values))),
            "maxMinor": comp_values[-1],
            "methodology": methodology,
        }
    else:
        market_comp = {
            "sampleSize": 0,
            "currencyCode": primary_currency,
            "minMinor": None,
            "medianMinor": None,
            "avgMinor": None,
            "maxMinor": None,
            "methodology": "Amostra insuficiente de anúncios comparáveis no mesmo mercado e moeda.",
        }

    return {
        "currencyCode": primary_currency,
        "series": series,
        "initialAmountMinor": initial_minor,
        "currentAmountMinor": current_minor,
        "deltaMinor": delta_minor,
        "deltaPct": delta_pct,
        "listingDurationDays": duration_days,
        "marketComparison": market_comp,
    }


def build_negotiation_context(
    *,
    price_analysis: dict[str, Any],
    cost_forecast: dict[str, Any],
    odometer_analysis: dict[str, Any],
    damages: list[dict[str, Any]],
    latest_snapshot: dict[str, Any] | None,
    maints: list[dict[str, Any]],
    docs: list[dict[str, Any]],
) -> dict[str, Any]:
    """Motor 6: defaults para o simulador de negociação + perguntas verificáveis."""
    currency = str(price_analysis.get("currencyCode") or "BRL")
    market = price_analysis.get("marketComparison") or {}
    h12 = ((cost_forecast.get("horizons") or {}).get("12")) or {}

    asking = price_analysis.get("currentAmountMinor")
    market_ref = market.get("medianMinor")
    maint_12m = h12.get("totalCentralMinor") if cost_forecast.get("estimable") else None

    questions: list[str] = []
    if odometer_analysis.get("hasDivergence"):
        questions.append(
            "Há divergência nas leituras de quilometragem registradas. "
            "Você pode apresentar comprovantes datados ou laudo para esclarecer o histórico?"
        )
    front_t = str((latest_snapshot or {}).get("frontTiresCondition") or "")
    rear_t = str((latest_snapshot or {}).get("rearTiresCondition") or "")
    if front_t in ("at_limit", "25_pct") or rear_t in ("at_limit", "25_pct"):
        questions.append(
            "Os pneus foram sinalizados com desgaste acentuado. "
            "Qual a data de fabricação (DOT) e há margem no valor para troca?"
        )
    if any(d.get("isRepaired") for d in damages):
        questions.append(
            "Há reparo documentado (Antes e Depois). "
            "O serviço foi realizado em funilaria/concessionária com nota fiscal ou garantia?"
        )
    if any(not d.get("isRepaired") for d in damages):
        questions.append(
            "Existem avarias não reparadas registradas. "
            "Já existe orçamento estimado para correção?"
        )
    if not maints and not docs:
        questions.append(
            "Não constam revisões ou comprovantes anexados na plataforma. "
            "O manual carimbado e notas de manutenção estão disponíveis na visita?"
        )
    questions.append(
        "O veículo aceita inspeção pré-compra independente (pintura, estrutura e scanner) "
        "antes do fechamento?"
    )

    return {
        "currencyCode": currency,
        "askingPriceMinor": asking,
        "marketReferenceMinor": market_ref,
        "estimatedMaintenance12mMinor": maint_12m,
        "additionalExpensesMinor": None,
        "suggestedQuestions": questions,
        "disclaimer": (
            "Simulação referencial de custo pós-compra: não representa oferta de crédito, "
            "preço justo obrigatório nem altera o histórico registrado do veículo."
        ),
    }
