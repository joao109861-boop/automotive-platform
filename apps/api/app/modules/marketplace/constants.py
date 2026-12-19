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
    {
        "id": "pkg-private-single-30d",
        "code": "private_single_30d",
        "seller_scope": "private_seller",
        "name_pt": "Anúncio Único — 1 mês (30 dias)",
        "name_es": "Anuncio Único — 1 mes (30 días)",
        "duration_days": 30,
        "is_sandbox": True,
    },
    {
        "id": "pkg-private-single-60d",
        "code": "private_single_60d",
        "seller_scope": "private_seller",
        "name_pt": "Anúncio — 2 meses (60 dias)",
        "name_es": "Anuncio — 2 meses (60 días)",
        "duration_days": 60,
        "is_sandbox": True,
    },
    {
        "id": "pkg-private-until-sold",
        "code": "private_until_sold",
        "seller_scope": "private_seller",
        "name_pt": "Anúncio Até Vender (renovação gratuita a cada 30d)",
        "name_es": "Anuncio Hasta Vender (renovación gratuita cada 30d)",
        "duration_days": 365,
        "is_sandbox": True,
    },
)

SANDBOX_PRICING_NOTICE = (
    "Modo sandbox (Etapa 06): publicação vinculada a pacote/assinatura de teste; "
    "valores comerciais definitivos serão configurados na Etapa 07."
)
