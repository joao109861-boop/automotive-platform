"""Fixtures autorizadas de manuais/intervalos e mensagens normativas (Etapa 08)."""

from __future__ import annotations

from typing import TypedDict

EXTERNAL_PAYMENT_NOTICE = (
    "Pagamento direto à oficina/prestador fora da plataforma; "
    "a plataforma não custodia valores de serviço."
)

ROLLBACK_REVIEW_NOTE = (
    "Queda de quilometragem detectada em relação a registro anterior; "
    "encaminhada para revisão técnica (sem acusação automática de fraude)."
)

UNAVAILABLE_MANUAL_DISCLAIMER = (
    "Manual autorizado não vinculado a esta configuração técnica; "
    "nenhum intervalo de manutenção é inventado."
)


class AuthorizedManualSeed(TypedDict):
    id: str
    configuration_id: str
    market_code: str
    title: str
    edition_year: int
    official_source_url: str


class AuthorizedRuleSeed(TypedDict):
    id: str
    manual_edition_id: str
    configuration_id: str
    service_code: str
    title: str
    category: str
    interval_km: int
    interval_months: int
    severe_interval_km: int
    severe_interval_months: int
    source_section_ref: str


AUTHORIZED_MANUAL_EDITIONS: tuple[AuthorizedManualSeed, ...] = (
    {
        "id": "man-corolla-br-2023",
        "configuration_id": "cfg-toyota-corolla-br-2023-hybrid",
        "market_code": "BR",
        "title": "Guia de Manutenção Autorizada — Corolla Altis Hybrid 2023 (Fixture BR)",
        "edition_year": 2023,
        "official_source_url": "https://example.invalid/authorized-fixture/corolla-br-2023",
    },
    {
        "id": "man-haval-h6-br-2024",
        "configuration_id": "cfg-gwm-haval-h6-br-2024-phev34",
        "market_code": "BR",
        "title": "Guia de Manutenção Autorizada — Haval H6 PHEV34 2024 (Fixture BR)",
        "edition_year": 2024,
        "official_source_url": "https://example.invalid/authorized-fixture/haval-h6-br-2024",
    },
    {
        "id": "man-hilux-py-2022",
        "configuration_id": "cfg-toyota-hilux-py-2022-srx",
        "market_code": "PY",
        "title": "Guía de Mantenimiento Autorizada — Hilux SRX 2022 (Fixture PY)",
        "edition_year": 2022,
        "official_source_url": "https://example.invalid/authorized-fixture/hilux-py-2022",
    },
    {
        "id": "man-corolla-jp-2019",
        "configuration_id": "cfg-toyota-corolla-jp-2019-axio",
        "market_code": "JP",
        "title": "Authorized Maintenance Reference — Corolla Axio 2019 (Fixture JP)",
        "edition_year": 2019,
        "official_source_url": "https://example.invalid/authorized-fixture/corolla-jp-2019",
    },
)

AUTHORIZED_MAINTENANCE_RULES: tuple[AuthorizedRuleSeed, ...] = (
    {
        "id": "rule-corolla-br-oil",
        "manual_edition_id": "man-corolla-br-2023",
        "configuration_id": "cfg-toyota-corolla-br-2023-hybrid",
        "service_code": "oil_filters",
        "title": "Troca de óleo do motor e filtro de óleo",
        "category": "mechanics",
        "interval_km": 10000,
        "interval_months": 12,
        "severe_interval_km": 5000,
        "severe_interval_months": 6,
        "source_section_ref": "Fixture Autorizada · Manutenção Periódica (§1)",
    },
    {
        "id": "rule-corolla-br-brake",
        "manual_edition_id": "man-corolla-br-2023",
        "configuration_id": "cfg-toyota-corolla-br-2023-hybrid",
        "service_code": "brake_fluid_inspection",
        "title": "Inspeção e substituição de fluido de freio / pastilhas",
        "category": "mechanics",
        "interval_km": 20000,
        "interval_months": 24,
        "severe_interval_km": 10000,
        "severe_interval_months": 12,
        "source_section_ref": "Fixture Autorizada · Sistema de Freios (§2)",
    },
    {
        "id": "rule-corolla-br-hybrid-coolant",
        "manual_edition_id": "man-corolla-br-2023",
        "configuration_id": "cfg-toyota-corolla-br-2023-hybrid",
        "service_code": "hybrid_inverter_coolant",
        "title": "Inspeção de arrefecimento híbrido e filtro da bateria HV",
        "category": "auto_electric",
        "interval_km": 30000,
        "interval_months": 24,
        "severe_interval_km": 15000,
        "severe_interval_months": 12,
        "source_section_ref": "Fixture Autorizada · Sistema Híbrido (§3)",
    },
    {
        "id": "rule-haval-br-oil",
        "manual_edition_id": "man-haval-h6-br-2024",
        "configuration_id": "cfg-gwm-haval-h6-br-2024-phev34",
        "service_code": "oil_filters",
        "title": "Troca de óleo do motor DHT/PHEV e filtros",
        "category": "mechanics",
        "interval_km": 12000,
        "interval_months": 12,
        "severe_interval_km": 6000,
        "severe_interval_months": 6,
        "source_section_ref": "Fixture Autorizada · PHEV (§1)",
    },
    {
        "id": "rule-hilux-py-diesel",
        "manual_edition_id": "man-hilux-py-2022",
        "configuration_id": "cfg-toyota-hilux-py-2022-srx",
        "service_code": "oil_filters",
        "title": "Cambio de aceite turbodiésel y filtro separador",
        "category": "mechanics",
        "interval_km": 10000,
        "interval_months": 12,
        "severe_interval_km": 5000,
        "severe_interval_months": 6,
        "source_section_ref": "Fixture Autorizada PY · Motor 1GD (§1)",
    },
    {
        "id": "rule-corolla-jp-oil",
        "manual_edition_id": "man-corolla-jp-2019",
        "configuration_id": "cfg-toyota-corolla-jp-2019-axio",
        "service_code": "oil_filters",
        "title": "Troca de óleo CVT/motor e inspeção de importado",
        "category": "mechanics",
        "interval_km": 10000,
        "interval_months": 12,
        "severe_interval_km": 5000,
        "severe_interval_months": 6,
        "source_section_ref": "Fixture Autorizada JP (§1)",
    },
)
