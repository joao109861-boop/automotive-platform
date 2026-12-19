"""Constantes sandbox e helpers criptográficos HMAC para Comercialização (Etapa 07)."""

from __future__ import annotations

import hashlib
import hmac
import os
from typing import TypedDict

SANDBOX_PRICING_NOTICE = (
    "Valores e durações em modo SANDBOX (pendentes de aprovação comercial; "
    "nenhuma cobrança financeira real é efetuada)."
)


class SandboxPlanSpec(TypedDict):
    code: str
    name: str
    target_profile_type: str
    billing_cycle: str
    amount_minor: int
    currency_code: str
    unlimited_listings: bool
    ai_credits_monthly_allowance: int
    modules: tuple[str, ...]


class SandboxModuleSpec(TypedDict):
    key: str
    name: str
    description: str


class SandboxTopupSpec(TypedDict):
    code: str
    name: str
    credits: int
    amount_minor: int
    currency_code: str


SANDBOX_MODULES: tuple[SandboxModuleSpec, ...] = (
    {
        "key": "marketplace_unlimited",
        "name": "Anúncios Ilimitados (Sandbox)",
        "description": "Publicação sem limite de anúncios enquanto assinatura ativa.",
    },
    {
        "key": "autostudio_branding",
        "name": "AutoStudio Showroom & Marca",
        "description": "Identidade visual aplicada ao cenário virtual sem alterar o veículo.",
    },
    {
        "key": "b2b_exchange_network",
        "name": "Rede B2B de Permutas",
        "description": "Estoque privado entre lojas físicas e concessionárias habilitadas.",
    },
    {
        "key": "commercial_deals_desk",
        "name": "Mesa de Negócios e Chat",
        "description": "Ofertas simples com limiar privado, permutas e atendimento auditado.",
    },
)

SANDBOX_PLANS: tuple[SandboxPlanSpec, ...] = (
    {
        "code": "pro_independent_monthly",
        "name": "Independente PRO Mensal (Sandbox)",
        "target_profile_type": "independent_pro",
        "billing_cycle": "monthly",
        "amount_minor": 19900,
        "currency_code": "BRL",
        "unlimited_listings": True,
        "ai_credits_monthly_allowance": 30,
        "modules": (
            "marketplace_unlimited",
            "autostudio_branding",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "dealer_base_monthly",
        "name": "Loja Própria Base Mensal (Sandbox)",
        "target_profile_type": "dealer",
        "billing_cycle": "monthly",
        "amount_minor": 49900,
        "currency_code": "BRL",
        "unlimited_listings": True,
        "ai_credits_monthly_allowance": 60,
        "modules": (
            "marketplace_unlimited",
            "autostudio_branding",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "dealer_b2b_exchange_addon",
        "name": "Loja Própria + Rede B2B Permutas (Sandbox)",
        "target_profile_type": "dealer",
        "billing_cycle": "monthly",
        "amount_minor": 69900,
        "currency_code": "BRL",
        "unlimited_listings": True,
        "ai_credits_monthly_allowance": 90,
        "modules": (
            "marketplace_unlimited",
            "autostudio_branding",
            "b2b_exchange_network",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "pro_10",
        "name": "Independente PRO 10 (até 10 carros)",
        "target_profile_type": "independent_pro",
        "billing_cycle": "monthly",
        "amount_minor": 14900,
        "currency_code": "BRL",
        "unlimited_listings": False,
        "ai_credits_monthly_allowance": 25,
        "modules": (
            "autostudio_branding",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "pro_25",
        "name": "Independente PRO 25 (até 25 carros)",
        "target_profile_type": "independent_pro",
        "billing_cycle": "monthly",
        "amount_minor": 24900,
        "currency_code": "BRL",
        "unlimited_listings": False,
        "ai_credits_monthly_allowance": 50,
        "modules": (
            "autostudio_branding",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "dealer_start_50",
        "name": "Loja Start 50 (até 50 carros)",
        "target_profile_type": "dealer",
        "billing_cycle": "monthly",
        "amount_minor": 39900,
        "currency_code": "BRL",
        "unlimited_listings": False,
        "ai_credits_monthly_allowance": 60,
        "modules": (
            "autostudio_branding",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "dealer_pro_100",
        "name": "Loja Pro 100 (até 100 carros)",
        "target_profile_type": "dealer",
        "billing_cycle": "monthly",
        "amount_minor": 64900,
        "currency_code": "BRL",
        "unlimited_listings": False,
        "ai_credits_monthly_allowance": 120,
        "modules": (
            "autostudio_branding",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "dealer_scale_200",
        "name": "Loja Scale 200 (até 200 carros)",
        "target_profile_type": "dealer",
        "billing_cycle": "monthly",
        "amount_minor": 99900,
        "currency_code": "BRL",
        "unlimited_listings": False,
        "ai_credits_monthly_allowance": 220,
        "modules": (
            "autostudio_branding",
            "b2b_exchange_network",
            "commercial_deals_desk",
        ),
    },
    {
        "code": "dealer_unlimited",
        "name": "Loja Ilimitado / Enterprise",
        "target_profile_type": "dealer",
        "billing_cycle": "monthly",
        "amount_minor": 179000,
        "currency_code": "BRL",
        "unlimited_listings": True,
        "ai_credits_monthly_allowance": 450,
        "modules": (
            "marketplace_unlimited",
            "autostudio_branding",
            "b2b_exchange_network",
            "commercial_deals_desk",
        ),
    },
)

SANDBOX_PACKAGE_PRICES: dict[str, tuple[int, str]] = {
    "sandbox_private_30d": (4900, "BRL"),
    "sandbox_pro_unlimited": (0, "BRL"),
    "sandbox_dealer_modular": (0, "BRL"),
    "private_single_30d": (4900, "BRL"),
    "private_single_60d": (7900, "BRL"),
    "private_until_sold": (12900, "BRL"),
}

SANDBOX_CREDIT_TOPUPS: tuple[SandboxTopupSpec, ...] = (
    {
        "code": "credits_sandbox_20",
        "name": "Pacote 20 Créditos IA/Showroom (Sandbox)",
        "credits": 20,
        "amount_minor": 3900,
        "currency_code": "BRL",
    },
    {
        "code": "credits_sandbox_50",
        "name": "Pacote 50 Créditos IA/Showroom (Sandbox)",
        "credits": 50,
        "amount_minor": 7900,
        "currency_code": "BRL",
    },
)


def get_sandbox_webhook_secret() -> str:
    return (
        os.environ.get("SANDBOX_WEBHOOK_SECRET", "").strip()
        or "sandbox-webhook-dev-secret-not-for-production"
    )


def sign_sandbox_webhook(raw_body: bytes) -> str:
    secret = get_sandbox_webhook_secret().encode("utf-8")
    return hmac.new(secret, raw_body, hashlib.sha256).hexdigest()


def verify_sandbox_webhook_signature(raw_body: bytes, signature: str | None) -> bool:
    if not signature or not signature.strip():
        return False
    expected = sign_sandbox_webhook(raw_body)
    return hmac.compare_digest(expected, signature.strip().lower())
