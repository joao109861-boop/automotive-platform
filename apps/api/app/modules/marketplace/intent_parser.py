"""Parser determinístico de intenção de busca (texto/voz) para AI Gateway sandbox."""

from __future__ import annotations

import re
import time
from dataclasses import dataclass


@dataclass(frozen=True)
class ParsedIntentResult:
    country_code: str | None
    currency_code: str | None
    max_amount_minor: int | None
    body_style: str | None
    fuel_type: str | None
    transmission_type: str | None
    drivetrain: str | None
    accepts_exchange: bool | None
    use_case_tags: list[str]
    keywords: list[str]
    explanation: str
    clarifying_questions: list[str]
    provider: str
    model: str
    prompt_version: str
    latency_ms: int
    paid_call_blocked: bool


def _extract_max_amount_minor(text: str, currency: str | None) -> int | None:
    patterns = (
        r"(?:ate|até|hasta|maximo|máximo|menos de|abaixo de)"
        r"\s*(?:r\$|usd|gs|pyg)?\s*([\d.,]+)\s*(mil|k|milhao|milhão|millones)?",
        r"(?:r\$|usd|pyg|gs)\s*([\d.,]+)\s*(mil|k)?",
    )
    for pattern in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if not match:
            continue
        raw_num = match.group(1).strip()
        unit = (match.group(2) or "").strip().lower()
        cleaned = raw_num.replace(".", "").replace(",", "") if "." in raw_num else raw_num
        try:
            base_val = int(float(cleaned))
        except ValueError:
            continue
        if unit in ("mil", "k"):
            base_val *= 1000
        elif unit in ("milhao", "milhão", "millones"):
            base_val *= 1_000_000
        # PYG não possui centavos; BRL/USD armazenam em centavos (unidade mínima x100)
        return base_val if currency == "PYG" else base_val * 100
    return None


def parse_buyer_intent(
    raw_query: str,
    *,
    input_mode: str = "text",
    ai_paid_calls_enabled: bool = False,
) -> ParsedIntentResult:
    """Converte busca natural em filtros SQL estruturados sem chamadas pagas externas."""
    started = time.perf_counter()
    normalized = raw_query.strip().lower()

    country_code: str | None = None
    if re.search(r"\b(paraguai|paraguay|assuncao|assunção|asuncion|py)\b", normalized):
        country_code = "PY"
    elif re.search(r"\b(brasil|brazil|sao paulo|são paulo|curitiba|br)\b", normalized):
        country_code = "BR"

    currency_code: str | None = None
    if re.search(r"\b(pyg|guarani|guaranis|guaraníes|gs)\b", normalized):
        currency_code = "PYG"
    elif re.search(r"\b(usd|dolar|dólar|dolares|dólares)\b", normalized):
        currency_code = "USD"
    elif re.search(r"(r\$|\bbrl\b|\breais\b)", normalized):
        currency_code = "BRL"
    elif country_code == "BR":
        currency_code = "BRL"

    max_amount_minor = _extract_max_amount_minor(normalized, currency_code)

    body_style: str | None = None
    if re.search(r"\b(suv|utilitario|utilitário)\b", normalized):
        body_style = "suv"
    elif re.search(r"\b(pickup|picape|camioneta)\b", normalized):
        body_style = "pickup"
    elif re.search(r"\b(sedan|sedã)\b", normalized):
        body_style = "sedan"
    elif re.search(r"\b(hatch|hatchback|compacto)\b", normalized):
        body_style = "hatchback"

    fuel_type: str | None = None
    if re.search(r"\b(phev|plug-in|plugin)\b", normalized):
        fuel_type = "phev"
    elif re.search(r"\b(hibrido|híbrido|hybrid)\b", normalized):
        fuel_type = "hybrid"
    elif re.search(r"\b(diesel|diésel)\b", normalized):
        fuel_type = "diesel"
    elif re.search(r"\b(eletrico|elétrico|electric)\b", normalized):
        fuel_type = "electric"
    elif re.search(r"\bflex\b", normalized):
        fuel_type = "flex"

    transmission_type: str | None = None
    if re.search(r"\b(automatico|automático|automatic|cvt|ecvt|dht)\b", normalized):
        transmission_type = "automatic"
    elif re.search(r"\bmanual\b", normalized):
        transmission_type = "manual"

    drivetrain: str | None = None
    if re.search(r"\b(4x4|4wd)\b", normalized):
        drivetrain = "4WD"
    elif re.search(r"\bawd\b", normalized):
        drivetrain = "AWD"

    accepts_exchange: bool | None = None
    if re.search(r"\b(permuta|troca|parte de pago|cambalache)\b", normalized):
        accepts_exchange = True

    use_tags: list[str] = []
    for tag, rx in (
        ("familiar", r"\b(familia|família|familiar|filhos|hijos)\b"),
        ("urbano", r"\b(urbano|cidade|ciudad)\b"),
        ("rural", r"\b(rural|fazenda|campo|estancia|trilha)\b"),
        ("executivo", r"\b(executivo|ejecutivo|trabalho|trabajo)\b"),
        ("viagem", r"\b(viagem|viagens|viaje|estrada|ruta)\b"),
    ):
        if re.search(rx, normalized):
            use_tags.append(tag)

    keywords = [
        tok
        for tok in re.findall(r"[a-z0-9]{3,}", normalized)
        if tok
        in {
            "toyota",
            "corolla",
            "hilux",
            "haval",
            "gwm",
            "jdm",
            "axio",
            "altis",
            "srx",
            "phev34",
            "rhd",
            "lhd",
        }
    ]

    extracted_parts: list[str] = []
    if body_style:
        extracted_parts.append(f"carroceria={body_style}")
    if fuel_type:
        extracted_parts.append(f"combustível={fuel_type}")
    if transmission_type:
        extracted_parts.append(f"transmissão={transmission_type}")
    if drivetrain:
        extracted_parts.append(f"tração={drivetrain}")
    if country_code:
        extracted_parts.append(f"país={country_code}")
    if max_amount_minor is not None:
        extracted_parts.append(f"orçamento_max_minor={max_amount_minor} ({currency_code or 'BRL'})")
    if accepts_exchange:
        extracted_parts.append("aceita_permuta=sim")
    if keywords:
        extracted_parts.append(f"palavras={','.join(keywords)}")

    explanation = (
        f"Intenção ({input_mode}) estruturada em filtros objetivos: {', '.join(extracted_parts)}."
        if extracted_parts
        else f"Busca textual ampla ({input_mode}) sem filtros restritivos detectados."
    )

    clarifying: list[str] = []
    if max_amount_minor is None:
        clarifying.append("Qual faixa máxima de orçamento deseja definir (em BRL, PYG ou USD)?")
    if country_code is None:
        clarifying.append("Prefere filtrar anúncios no Brasil (BR) ou no Paraguai (PY)?")

    elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))
    return ParsedIntentResult(
        country_code=country_code,
        currency_code=currency_code,
        max_amount_minor=max_amount_minor,
        body_style=body_style,
        fuel_type=fuel_type,
        transmission_type=transmission_type,
        drivetrain=drivetrain,
        accepts_exchange=accepts_exchange,
        use_case_tags=use_tags,
        keywords=keywords,
        explanation=explanation,
        clarifying_questions=clarifying,
        provider="sandbox-intent-gateway",
        model="deterministic-rules-v1",
        prompt_version="etapa06-v1",
        latency_ms=elapsed_ms,
        paid_call_blocked=not ai_paid_calls_enabled,
    )
