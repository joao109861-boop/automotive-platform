"""Constantes, templates padrão, validação E.164 e filtros anti-bot para QR & Vendedores."""

from __future__ import annotations

import re
import secrets

PUBLIC_ID_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"

SHARE_SOURCES: tuple[str, ...] = (
    "qr_vehicle",
    "dealer_share",
    "seller_share",
    "whatsapp",
    "social",
    "internal_search",
    "direct",
    "campaign",
)

BOT_USER_AGENT_RE = re.compile(
    r"(bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp/|"
    r"telegrambot|twitterbot|linkedinbot|headlesschrome|phantomjs|curl/|wget/|python-requests)",
    re.IGNORECASE,
)

E164_PHONE_RE = re.compile(r"^\+[1-9]\d{7,14}$")

DEFAULT_WHATSAPP_TEMPLATES: dict[str, str] = {
    "pt-BR": (
        "Olá, [Nome do vendedor]! Tenho interesse no veículo [Marca] [Modelo] [Versão], "
        "ano [Ano], anunciado na plataforma. Gostaria de receber mais informações.\n\n"
        "[Contexto da visita]\n"
        "Código do anúncio: [Código]\n"
        "Link: [URL pública do anúncio]"
    ),
    "es-PY": (
        "¡Hola, [Nome do vendedor]! Tengo interés en el vehículo [Marca] [Modelo] [Versão], "
        "año [Ano], publicado en la plataforma. Me gustaría recibir más información.\n\n"
        "[Contexto da visita]\n"
        "Código del aviso: [Código]\n"
        "Enlace: [URL pública do anúncio]"
    ),
}

QR_VISIT_CONTEXT_LINE: dict[str, str] = {
    "pt-BR": "Conheci este veículo durante uma visita à loja e gostaria de mais informações.",
    "es-PY": "Conocí este vehículo durante una visita a la tienda y me gustaría más información.",
}

UNAVAILABLE_STATUS_MESSAGES: dict[str, dict[str, str]] = {
    "sold": {
        "pt-BR": "Este veículo já foi vendido e não está mais disponível para negociação.",
        "es-PY": "Este vehículo ya fue vendido y ya no está disponible para negociación.",
    },
    "reserved": {
        "pt-BR": "Este veículo está reservado no momento. Veja opções semelhantes da loja abaixo.",
        "es-PY": (
            "Este vehículo está reservado en este momento. Vea opciones similares de la tienda."
        ),
    },
    "paused": {
        "pt-BR": "Este anúncio foi pausado temporariamente pelo anunciante.",
        "es-PY": "Este aviso fue pausado temporalmente por el anunciante.",
    },
    "expired": {
        "pt-BR": "A vigência deste anúncio expirou.",
        "es-PY": "La vigencia de este aviso ha expirado.",
    },
    "removed": {
        "pt-BR": "Este anúncio foi removido ou encerrado pelo anunciante.",
        "es-PY": "Este aviso fue retirado o cerrado por el anunciante.",
    },
    "withdrawn": {
        "pt-BR": "Este anúncio foi retirado de exibição pelo anunciante.",
        "es-PY": "Este aviso fue retirado de publicación por el anunciante.",
    },
}


def generate_public_listing_id() -> str:
    """Gera identificador público único e permanente no formato AF-XXXXXXXX."""
    suffix = "".join(secrets.choice(PUBLIC_ID_ALPHABET) for _ in range(8))
    return f"AF-{suffix}"


def generate_share_token() -> str:
    """Gera token opaco para links rastreáveis de compartilhamento."""
    return f"st_{secrets.token_urlsafe(12).replace('-', '').replace('_', '')[:16]}"


def normalize_phone_e164(raw_phone: str | None, default_country_code: str = "+55") -> str | None:
    """Normaliza telefone para formato E.164 (+5511999998888) ou lança ValueError."""
    if raw_phone is None:
        return None
    stripped = raw_phone.strip()
    if not stripped:
        return None
    digits_only = re.sub(r"[^\d+]", "", stripped)
    if not digits_only.startswith("+"):
        cc_digits = re.sub(r"\D", "", default_country_code or "+55") or "55"
        local_digits = re.sub(r"\D", "", digits_only)
        if local_digits.startswith(cc_digits) and len(local_digits) >= 10:
            candidate = f"+{local_digits}"
        else:
            candidate = f"+{cc_digits}{local_digits}"
    else:
        only_digits = re.sub(r"\D", "", digits_only)
        candidate = f"+{only_digits}"
    if not E164_PHONE_RE.match(candidate):
        raise ValueError(
            "Telefone/WhatsApp inválido: informe no formato internacional E.164 "
            "(ex: +5511999998888)."
        )
    return candidate
