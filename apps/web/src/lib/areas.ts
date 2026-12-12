import type { ProfileType } from "@automotive-platform/types";

export type AreaSlug =
  | "buyer"
  | "private-seller"
  | "independent-pro"
  | "dealer"
  | "workshop"
  | "parts-supplier"
  | "insurance-broker"
  | "admin";

export interface AreaDefinition {
  slug: AreaSlug;
  profileType: ProfileType;
  requiresOrganization: boolean;
  sidebarLinks: readonly string[];
}

export const AREA_DEFINITIONS: Record<AreaSlug, AreaDefinition> = {
  buyer: {
    slug: "buyer",
    profileType: "buyer",
    requiresOrganization: false,
    sidebarLinks: ["Resumo", "Buscas Salvas", "Favoritos", "Minha Garagem (Etapa 08)"]
  },
  "private-seller": {
    slug: "private-seller",
    profileType: "private_seller",
    requiresOrganization: false,
    sidebarLinks: ["Resumo", "Rascunhos", "Pacotes", "Ofertas Recebidas"]
  },
  "independent-pro": {
    slug: "independent-pro",
    profileType: "independent_pro",
    requiresOrganization: false,
    sidebarLinks: ["Resumo", "Vitrine PRO", "Especializações", "Recomendações"]
  },
  dealer: {
    slug: "dealer",
    profileType: "dealer",
    requiresOrganization: true,
    sidebarLinks: ["Resumo da Loja", "Filiais", "Equipe", "Permutas B2B"]
  },
  workshop: {
    slug: "workshop",
    profileType: "workshop",
    requiresOrganization: true,
    sidebarLinks: ["Resumo da Oficina", "Serviços", "Orçamentos", "Agenda"]
  },
  "parts-supplier": {
    slug: "parts-supplier",
    profileType: "parts_supplier",
    requiresOrganization: true,
    sidebarLinks: ["Resumo Autopeças", "Leads Regionais", "Propostas", "Catálogo Opcional"]
  },
  "insurance-broker": {
    slug: "insurance-broker",
    profileType: "insurance_broker",
    requiresOrganization: true,
    sidebarLinks: ["Resumo Corretora", "Produtos Modelo B", "Cotações", "Documentos"]
  },
  admin: {
    slug: "admin",
    profileType: "admin",
    requiresOrganization: false,
    sidebarLinks: ["Governança", "Verificação de Lojas", "Auditoria", "Custos IA"]
  }
};

export const PROFILE_TO_AREA_SLUG: Record<ProfileType, AreaSlug> = {
  buyer: "buyer",
  private_seller: "private-seller",
  independent_pro: "independent-pro",
  dealer: "dealer",
  workshop: "workshop",
  parts_supplier: "parts-supplier",
  insurance_broker: "insurance-broker",
  admin: "admin"
};
