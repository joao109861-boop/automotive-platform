# IMPLEMENTATION_PLAN.md — Mapa das 12 Etapas (Fase 1) e Portões

Seguimos estritamente a sequência definida na Seção 12 de [`docs/implementation/02_Technical_Architecture_Implementation.md`](implementation/02_Technical_Architecture_Implementation.md) e na Seção 4 de [`docs/implementation/03_Antigravity_Master_Prompt_Rev08_1.md`](implementation/03_Antigravity_Master_Prompt_Rev08_1.md):

1. **Etapa 01 — Fundação Tecnológica** *(Concluída nesta entrega; aguardando aceite)*
2. **Etapa 02 — Identidade Visual (Design System)** *(Próxima etapa proposta)*
3. **Etapa 03 — Autenticação e Perfis (Better Auth, Organizações, Permissões)**
4. **Etapa 04 — Vehicle Master (Catálogo e Base Técnica)**
5. **Etapa 05 — AutoStudio (Fotografias, Showroom, Moderação, Pré-venda)**
6. **Etapa 06 — Marketplace (Busca, Voz, Anúncios, Comparador)**
7. **Etapa 07 — Comercialização (Planos, Ofertas, Permutas, Lojas, Chat, Créditos)**
8. **Etapa 08 — AutoGarage e AutoService**
9. **Etapa 09 — AutoParts Connect**
10. **Etapa 10 — AutoInsurance**
11. **Etapa 11 — Inteligência Comercial**
12. **Etapa 12 — Homologação, PWA e Vercel Staging**

### Módulo Transversal Entregue — QR Code, Compartilhamento e Gestão de Vendedores (`feature/qr-code-sharing-sellers`)
- Integrado transversalmente às etapas de Marketplace (06), Comercialização (07), Hierarquia/Planos (Marco 2), Estoque/CRM (Marco 3) e Radar/Agentes IA (Marco 4): geração automática de `public_id` e QR Code permanente, área de compartilhamento pós-publicação, estúdio de fichas PDF Modelos A/B/C/D e lote, Equipe Comercial (`/app/team` e `/app/organization`), WhatsApp dinâmico com fallback, tratamento de anúncios vendidos/indisponíveis em `/v/[publicId]`, métricas por veículo/vendedor/loja e agente IA Premium de oportunidades QR/estoque.

**Fase 2 (F2)** e **Expansão Futura (FUT)** só podem ser iniciadas após aceite integral da Fase 1 e autorização específica.
