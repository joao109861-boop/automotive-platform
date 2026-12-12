"""Constantes de pacotes sandbox e regras de publicação controlada (Etapa 06)."""

from __future__ import annotations

LISTING_PACKAGES: tuple[dict[str, str | int | bool], ...] = (
    {
        "id": "pkg-free-individual-active",
        "code": "free_individual_active",
        "seller_scope": "private_seller",
        "name_pt": "Anúncio Particular Gratuito (1 ativo por conta)",
        "name_es": "Anuncio Particular Gratuito (1 activo por cuenta)",
        "duration_days": 90,
        "is_sandbox": False,
    },
    {
        "id": "pkg-sandbox-private-30d",
        "code": "sandbox_private_30d",
        "seller_scope": "private_seller",
        "name_pt": "Pacote Particular Adicional 30 dias (Sandbox)",
        "name_es": "Paquete Particular Adicional 30 días (Sandbox)",
        "duration_days": 30,
        "is_sandbox": True,
    },
    {
        "id": "pkg-sandbox-pro-unlimited",
        "code": "sandbox_pro_unlimited",
        "seller_scope": "independent_pro",
        "name_pt": "Assinatura PRO Ativa — Anúncios Ilimitados (Sandbox)",
        "name_es": "Suscripción PRO Activa — Anuncios Ilimitados (Sandbox)",
        "duration_days": 30,
        "is_sandbox": True,
    },
    {
        "id": "pkg-sandbox-dealer-modular",
        "code": "sandbox_dealer_modular",
        "seller_scope": "dealer",
        "name_pt": "Módulo Loja Física Ativo (Sandbox)",
        "name_es": "Módulo Tienda Física Activo (Sandbox)",
        "duration_days": 30,
        "is_sandbox": True,
    },
)

SANDBOX_PRICING_NOTICE = (
    "Modo sandbox (Etapa 06): publicação vinculada a pacote/assinatura de teste; "
    "valores comerciais definitivos serão configurados na Etapa 07."
)
