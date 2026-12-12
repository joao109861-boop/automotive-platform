"""Fixtures autorizadas e extração determinística para AutoParts Connect (Etapa 09)."""

from __future__ import annotations

import re
from typing import TypedDict

EXTERNAL_PARTS_PAYMENT_NOTICE = (
    "Pagamento externo direto ao fornecedor; sem controle de estoque integrado e sem "
    "avaliações ou recomendações públicas de autopeças."
)

NO_LEAD_SEARCH_NOTICE = (
    "Pesquisa consultiva: nenhum lead foi enviado aos fornecedores até que você "
    "autorize explicitamente a solicitação."
)


class PartsCategorySeed(TypedDict):
    code: str
    name_pt: str
    name_es: str


class PartsCatalogSeed(TypedDict):
    id: str
    category_code: str
    canonical_name: str
    oem_code: str
    equivalent_codes: tuple[str, ...]
    manufacturer_brand: str
    reference_price_min_minor: int
    reference_price_max_minor: int
    currency_code: str
    configuration_id: str | None
    make_name: str
    model_name: str
    year_from: int
    year_to: int
    compatibility_confidence: str
    notes: str


PARTS_CATEGORIES: tuple[PartsCategorySeed, ...] = (
    {
        "code": "filters_fluids",
        "name_pt": "Filtros e Fluidos",
        "name_es": "Filtros y Fluidos",
    },
    {
        "code": "brakes",
        "name_pt": "Freios e Pastilhas",
        "name_es": "Frenos y Pastillas",
    },
    {
        "code": "suspension",
        "name_pt": "Suspensão e Direção",
        "name_es": "Suspensión y Dirección",
    },
    {
        "code": "electrical_hybrid",
        "name_pt": "Elétrica e Sistema Híbrido",
        "name_es": "Eléctrica y Sistema Híbrido",
    },
    {
        "code": "engine_belts",
        "name_pt": "Motor e Correias",
        "name_es": "Motor y Correas",
    },
    {
        "code": "body_lighting",
        "name_pt": "Lataria e Iluminação",
        "name_es": "Carrocería e Iluminación",
    },
    {
        "code": "tires_wheels",
        "name_pt": "Pneus e Rodas",
        "name_es": "Neumáticos y Ruedas",
    },
)

PARTS_CATALOG_FIXTURE: tuple[PartsCatalogSeed, ...] = (
    {
        "id": "part-corolla-oil-filter",
        "category_code": "filters_fluids",
        "canonical_name": "Filtro de óleo do motor (Híbrido 1.8)",
        "oem_code": "90915-YZZN1",
        "equivalent_codes": ("WO-130", "OC-1404"),
        "manufacturer_brand": "Toyota Genuine / Denso",
        "reference_price_min_minor": 6800,
        "reference_price_max_minor": 12500,
        "currency_code": "BRL",
        "configuration_id": "cfg-toyota-corolla-br-2023-hybrid",
        "make_name": "Toyota",
        "model_name": "Corolla Hybrid",
        "year_from": 2020,
        "year_to": 2024,
        "compatibility_confidence": "confirmed_oem",
        "notes": "Aplicável ao motor 2ZR-FXE mediante confirmação de chassi.",
    },
    {
        "id": "part-corolla-front-pads",
        "category_code": "brakes",
        "canonical_name": "Jogo de pastilhas de freio dianteiras",
        "oem_code": "04465-02440",
        "equivalent_codes": ("PD-1940", "BB-4465"),
        "manufacturer_brand": "Toyota / Advics",
        "reference_price_min_minor": 24000,
        "reference_price_max_minor": 46000,
        "currency_code": "BRL",
        "configuration_id": "cfg-toyota-corolla-br-2023-hybrid",
        "make_name": "Toyota",
        "model_name": "Corolla Hybrid",
        "year_from": 2020,
        "year_to": 2024,
        "compatibility_confidence": "probable_verify_vin",
        "notes": "Confirmar diâmetro do disco pelo VIN antes da compra.",
    },
    {
        "id": "part-corolla-hv-filter",
        "category_code": "electrical_hybrid",
        "canonical_name": "Filtro de ventilação da bateria híbrida HV",
        "oem_code": "G92DH-12050",
        "equivalent_codes": ("HVF-1205",),
        "manufacturer_brand": "Toyota Genuine",
        "reference_price_min_minor": 11500,
        "reference_price_max_minor": 21000,
        "currency_code": "BRL",
        "configuration_id": "cfg-toyota-corolla-br-2023-hybrid",
        "make_name": "Toyota",
        "model_name": "Corolla Hybrid",
        "year_from": 2020,
        "year_to": 2024,
        "compatibility_confidence": "confirmed_oem",
        "notes": "Elemento filtrante do duto da bateria HV.",
    },
    {
        "id": "part-hilux-fuel-filter",
        "category_code": "filters_fluids",
        "canonical_name": "Filtro de combustible turbodiésel 2.8",
        "oem_code": "23390-0L070",
        "equivalent_codes": ("PEC-3044", "KX-492D"),
        "manufacturer_brand": "Toyota / Mahle",
        "reference_price_min_minor": 14000,
        "reference_price_max_minor": 28000,
        "currency_code": "BRL",
        "configuration_id": "cfg-toyota-hilux-py-2022-srx",
        "make_name": "Toyota",
        "model_name": "Hilux SRX",
        "year_from": 2016,
        "year_to": 2024,
        "compatibility_confidence": "probable_verify_vin",
        "notes": "Confirmar código exato do elemento separador no chassi.",
    },
)

_OEM_RE = re.compile(r"\b([A-Z0-9]{4,6}-[A-Z0-9]{4,6})\b", re.IGNORECASE)


def extract_parts_search_intent(raw_query: str) -> tuple[str | None, str | None, bool]:
    """Extrai código OEM ou pista categórica sem diagnosticar falha mecânica com certeza."""
    text = raw_query.strip()
    oem_match = _OEM_RE.search(text)
    extracted_oem = oem_match.group(1).upper() if oem_match else None

    low = text.lower()
    inferred_category: str | None = None
    if re.search(r"\b(filtro|oleo|óleo|aceite|fluido)\b", low):
        inferred_category = "filters_fluids"
    elif re.search(r"\b(freio|freno|pastilha|pastilla|disco)\b", low):
        inferred_category = "brakes"
    elif re.search(r"\b(bateria|hibrido|híbrido|eletrica|sensor)\b", low):
        inferred_category = "electrical_hybrid"
    elif re.search(r"\b(amortecedor|suspensao|suspensão|pivo)\b", low):
        inferred_category = "suspension"

    symptom_only = bool(
        re.search(r"\b(barulho|ruido|ruído|vibracao|vibração|falha|cheiro)\b", low)
    ) and extracted_oem is None
    return extracted_oem, inferred_category, symptom_only
