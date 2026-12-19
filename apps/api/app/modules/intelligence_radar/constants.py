"""Constantes e sanitização de texto para Inteligência IPD, Radar IA e Agentes."""

from __future__ import annotations

import re

JOB_TYPE_DAILY_RADAR = "DAILY_AI_OPPORTUNITY_SCAN"
AI_AGENTS_FEATURE_KEY = "ai_agents_daily"

DEFAULT_AI_AGENTS: tuple[dict[str, str], ...] = (
    {
        "code": "acquisition_analyst",
        "name": "Analista de Aquisição & Margem",
        "description": (
            "Avalia margem líquida estimada, custos de preparação e giro antes da compra."
        ),
        "category": "acquisition",
        "min_tier": "pro",
        "default_prompt_template": (
            "Avalie a margem e o risco de aquisição mantendo aprovação humana obrigatória."
        ),
    },
    {
        "code": "pricing_strategist",
        "name": "Estrategista de Precificação Regional",
        "description": (
            "Compara posicionamento do anúncio contra média regional BR/PY e índice IPD."
        ),
        "category": "pricing",
        "min_tier": "pro",
        "default_prompt_template": (
            "Sugira faixa competitiva consultiva baseada em oferta e procura regional."
        ),
    },
    {
        "code": "b2b_sourcing_scout",
        "name": "Curador B2B de Repasse Verificado",
        "description": (
            "Prioriza oportunidades na rede B2B de profissionais verificados sem ação autônoma."
        ),
        "category": "b2b",
        "min_tier": "pro",
        "default_prompt_template": (
            "Liste sinais consultivos para revisão humana sobre ofertas B2B compatíveis."
        ),
    },
    {
        "code": "commercial_qr_opportunities",
        "name": "Analista de Conversão QR & Estoque",
        "description": (
            "Analisa acessos QR vs digitais, contatos WhatsApp, aging em pátio e "
            "distribuição de vendedores com recomendações consultivas fundamentadas."
        ),
        "category": "stock",
        "min_tier": "pro",
        "default_prompt_template": (
            "Analise funil QR Code, aging e conversão por veículo sem executar alterações."
        ),
    },
)

INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"ignore\s+(all\s+|previous\s+)?instructions?", re.IGNORECASE),
    re.compile(r"\b(system|assistant|developer)\s*:", re.IGNORECASE),
    re.compile(r"<\s*/?\s*(script|system|prompt|tool)[^>]*>", re.IGNORECASE),
    re.compile(r"auto[-\s]*(buy|purchase|send|message|price)", re.IGNORECASE),
    re.compile(r"override\s+(price|system|rules?)", re.IGNORECASE),
)


def sanitize_untrusted_text(raw: str | None, *, max_len: int = 320) -> str:
    """Remove diretivas de injeção de prompt e normaliza texto não confiável de anúncios."""
    if not raw:
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", raw)
    for pattern in INJECTION_PATTERNS:
        cleaned = pattern.sub("[conteudo-sanitizado]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        return f"{cleaned[: max_len - 3].rstrip()}..."
    return cleaned
