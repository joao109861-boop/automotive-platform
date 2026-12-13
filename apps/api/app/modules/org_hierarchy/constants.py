"""Constantes RBAC organizacionais, permissões e fallback determinístico de geocodificação."""

from __future__ import annotations

from typing import TypedDict

ORG_PERMISSION_CATALOG: tuple[dict[str, str], ...] = (
    {
        "key": "org.view",
        "labelPt": "Visualizar organização e equipe",
        "labelEs": "Ver organización y equipo",
    },
    {
        "key": "org.manage_settings",
        "labelPt": "Gerenciar configurações gerais da organização",
        "labelEs": "Gestionar configuración general de la organización",
    },
    {
        "key": "org.manage_branches",
        "labelPt": "Gerenciar filiais e confirmar localização no mapa",
        "labelEs": "Gestionar sucursales y confirmar ubicación en el mapa",
    },
    {
        "key": "org.manage_roles",
        "labelPt": "Criar e editar cargos personalizados RBAC",
        "labelEs": "Crear y editar cargos personalizados RBAC",
    },
    {
        "key": "org.manage_members",
        "labelPt": "Adicionar, editar escopo e revogar membros",
        "labelEs": "Agregar, editar alcance y revocar miembros",
    },
    {
        "key": "org.manage_hierarchy",
        "labelPt": "Gerenciar vínculos de supervisão no organograma",
        "labelEs": "Gestionar vínculos de supervisión en el organigrama",
    },
    {
        "key": "org.view_audit",
        "labelPt": "Consultar trilha de auditoria",
        "labelEs": "Consultar historial de auditoría",
    },
    {
        "key": "inventory.view",
        "labelPt": "Consultar estoque da organização/filial",
        "labelEs": "Consultar inventario de la organización/sucursal",
    },
    {
        "key": "inventory.manage",
        "labelPt": "Gerenciar veículos em estoque",
        "labelEs": "Gestionar vehículos en inventario",
    },
    {
        "key": "listings.publish",
        "labelPt": "Publicar anúncios no escopo autorizado",
        "labelEs": "Publicar avisos en el alcance autorizado",
    },
    {
        "key": "listings.manage_all",
        "labelPt": "Gerir todos os anúncios da organização",
        "labelEs": "Gestionar todos los avisos de la organización",
    },
    {
        "key": "leads.view",
        "labelPt": "Visualizar leads do escopo",
        "labelEs": "Ver leads del alcance",
    },
    {
        "key": "leads.manage",
        "labelPt": "Redistribuir e gerenciar leads",
        "labelEs": "Redistribuir y gestionar leads",
    },
    {
        "key": "offers.respond",
        "labelPt": "Responder propostas comerciais",
        "labelEs": "Responder propuestas comerciales",
    },
    {
        "key": "finance.view",
        "labelPt": "Consultar relatórios financeiros",
        "labelEs": "Consultar reportes financieros",
    },
    {
        "key": "finance.manage",
        "labelPt": "Gerenciar finanças, planos e cobranças",
        "labelEs": "Gestionar finanzas, planes y cobros",
    },
    {
        "key": "verification.submit_branch",
        "labelPt": "Enviar verificação física de filial",
        "labelEs": "Enviar verificación física de sucursal",
    },
    {
        "key": "sellers.view",
        "labelPt": "Visualizar equipe comercial e indicadores de vendedores",
        "labelEs": "Ver equipo comercial e indicadores de vendedores",
    },
    {
        "key": "sellers.manage",
        "labelPt": "Cadastrar, editar, inativar vendedores e transferir veículos",
        "labelEs": "Registrar, editar, inactivar vendedores y transferir vehículos",
    },
)

ALL_ORG_PERMISSION_KEYS: tuple[str, ...] = tuple(item["key"] for item in ORG_PERMISSION_CATALOG)


class DefaultOrgRoleSpec(TypedDict):
    code: str
    name: str
    description: str
    rank_level: int
    permissions: tuple[str, ...]


DEFAULT_ORG_ROLES: tuple[DefaultOrgRoleSpec, ...] = (
    {
        "code": "owner",
        "name": "Proprietário (Owner)",
        "description": "Acesso total e governança da organização e último proprietário protegido.",
        "rank_level": 100,
        "permissions": ALL_ORG_PERMISSION_KEYS,
    },
    {
        "code": "admin",
        "name": "Administrador",
        "description": (
            "Gerencia equipe, hierarquia, cargos, filiais e operação sem controle financeiro raiz."
        ),
        "rank_level": 80,
        "permissions": (
            "org.view",
            "org.manage_branches",
            "org.manage_roles",
            "org.manage_members",
            "org.manage_hierarchy",
            "org.view_audit",
            "inventory.view",
            "inventory.manage",
            "listings.publish",
            "listings.manage_all",
            "leads.view",
            "leads.manage",
            "offers.respond",
            "verification.submit_branch",
            "sellers.view",
            "sellers.manage",
        ),
    },
    {
        "code": "manager",
        "name": "Gerente",
        "description": "Coordena estoque, anúncios, leads e verificação física da filial.",
        "rank_level": 60,
        "permissions": (
            "org.view",
            "inventory.view",
            "inventory.manage",
            "listings.publish",
            "listings.manage_all",
            "leads.view",
            "leads.manage",
            "offers.respond",
            "verification.submit_branch",
            "sellers.view",
            "sellers.manage",
        ),
    },
    {
        "code": "finance",
        "name": "Financeiro",
        "description": "Acesso dedicado a indicadores financeiros e faturamento.",
        "rank_level": 50,
        "permissions": ("org.view", "finance.view", "finance.manage"),
    },
    {
        "code": "seller",
        "name": "Vendedor",
        "description": "Operação de anúncios, atendimento e resposta a ofertas no escopo.",
        "rank_level": 40,
        "permissions": (
            "org.view",
            "inventory.view",
            "listings.publish",
            "leads.view",
            "offers.respond",
            "sellers.view",
        ),
    },
)

SANDBOX_GEO_PRESETS: tuple[dict[str, object], ...] = (
    {
        "city": "São Paulo",
        "stateRegion": "SP",
        "countryCode": "BR",
        "postalCode": "01310-100",
        "latitude": -23.561414,
        "longitude": -46.655881,
        "formattedAddress": "Av. Paulista, 1578 - Bela Vista, São Paulo - SP, Brasil",
    },
    {
        "city": "Curitiba",
        "stateRegion": "PR",
        "countryCode": "BR",
        "postalCode": "80010-000",
        "latitude": -25.428954,
        "longitude": -49.267137,
        "formattedAddress": "Av. Marechal Deodoro, 500 - Centro, Curitiba - PR, Brasil",
    },
    {
        "city": "Campinas",
        "stateRegion": "SP",
        "countryCode": "BR",
        "postalCode": "13010-111",
        "latitude": -22.90556,
        "longitude": -47.06083,
        "formattedAddress": "Av. Francisco Glicério, 935 - Centro, Campinas - SP, Brasil",
    },
    {
        "city": "Rio de Janeiro",
        "stateRegion": "RJ",
        "countryCode": "BR",
        "postalCode": "20040-002",
        "latitude": -22.906847,
        "longitude": -43.172896,
        "formattedAddress": "Av. Rio Branco, 156 - Centro, Rio de Janeiro - RJ, Brasil",
    },
    {
        "city": "Foz do Iguaçu",
        "stateRegion": "PR",
        "countryCode": "BR",
        "postalCode": "85851-000",
        "latitude": -25.547778,
        "longitude": -54.588056,
        "formattedAddress": "Av. Brasil, 850 - Centro, Foz do Iguaçu - PR, Brasil",
    },
    {
        "city": "Asunción",
        "stateRegion": "Capital",
        "countryCode": "PY",
        "postalCode": "001101",
        "latitude": -25.28646,
        "longitude": -57.647,
        "formattedAddress": "Av. Mariscal López 1200, Asunción, Paraguay",
    },
    {
        "city": "Ciudad del Este",
        "stateRegion": "Alto Paraná",
        "countryCode": "PY",
        "postalCode": "100101",
        "latitude": -25.509722,
        "longitude": -54.611111,
        "formattedAddress": "Av. San Blas 450, Ciudad del Este, Paraguay",
    },
    {
        "city": "Encarnación",
        "stateRegion": "Itapúa",
        "countryCode": "PY",
        "postalCode": "070101",
        "latitude": -27.33056,
        "longitude": -55.86667,
        "formattedAddress": "Av. Irrazábal 600, Encarnación, Paraguay",
    },
)

FORBIDDEN_CORPORATE_DOC_TERMS: tuple[str, ...] = (
    "cnpj",
    "ruc",
    "contrato_social",
    "constituicao",
    "business_license",
    "alvara_empresa",
    "empresa_verificada",
)
