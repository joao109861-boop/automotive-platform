# ARQUITETURA_MULTI_TENANT.md — Organizações, Filiais, Escopos e Localização (Marco 2)

**Referência:** `PLANO_IMPLEMENTACAO_CADASTROS_AUTOMOTIVO.md` (Revisão 02 — Seções 0, 5.2 e 5.3)

> **Regra de ouro:** É estritamente proibido exigir, aceitar ou exibir fluxo de verificação documental empresarial (CNPJ, RUC, contrato social, certidão ou licença comercial) e não existe selo `Empresa Verificada`.

## 1. Isolamento Multi-Tenant e Escopos
- **Tenant raiz:** `organizations.id`. Toda leitura ou mutação sob `/api/v1/organizations/{org_id}/...` exige vínculo ativo (`memberships.status = 'active'`) do usuário autenticado naquela organização (ou `admin` da plataforma nas rotas `/api/v1/admin/...`).
- **Filiais independentes (`branches`):** uma organização de tipo `dealer` pode possuir múltiplas filiais, cada uma com endereço, localização geográfica (`branch_locations`) e verificação física independente (`branch_physical_verifications`).
- **Escopos em `member_scopes`:**
  - `organization`: o membro enxerga e opera em todas as filiais da organização, limitado às permissões efetivas do seu cargo RBAC.
  - `branch`: o membro é restrito às filiais explícitas (`branch_id`) atribuídas no seu escopo.
- **Lojas virtuais vs. lojas físicas:**
  - Profissional autônomo / loja virtual (`independent_pro`) opera sem filiais físicas e **nunca** recebe o selo `physical_store_verified`.
  - Lojas físicas (`dealer`) operam com `organizations` + `branches` e podem solicitar verificação física por filial.

## 2. Localização com Leaflet + Geoapify e Confirmação Obrigatória de Alfinete
- Tabela `branch_locations` (PK `branch_id`): armazena `latitude`, `longitude`, `formatted_address`, `city`, `state_region`, `postal_code`, `country_code`, `geocode_source` (`geoapify | manual_pin | sandbox_geocode`), `pin_confirmed_at` e `confirmed_by_user_id`.
- Proxies de geocodificação no backend (`/api/v1/geo/geocode` e `/api/v1/geo/reverse`):
  - Quando `GEOAPIFY_API_KEY` está configurada, utiliza a API oficial Geoapify com fallback determinístico em caso de falha de rede.
  - Em sandbox/offline sem chave, resolve cidades e coordenadas determinísticas para `BR` e `PY`.
- **Confirmação explícita obrigatória:** `PUT /api/v1/organizations/{org_id}/branches/{branch_id}/location` exige `pinConfirmed: true`; sem confirmação manual do alfinete no mapa Leaflet, retorna `422` (`pin_confirmation_required`).
- **Filtro geográfico preparado:** `GET /api/v1/marketplace/listings` aceita parâmetros opcionais `lat`, `lng` e `radius_km` usando distância Haversine sobre `branch_locations`.

## 3. Selo `physical_store_verified` (Loja Física Verificada) por Filial
- Concedido em `verification_badges` com `subject_type = 'branch'` e `subject_id = branch_id`.
- Pré-requisitos obrigatórios avaliados antes do envio e na aprovação administrativa:
  1. Organização do tipo `dealer`.
  2. Filial com alfinete confirmado (`branch_locations.pin_confirmed_at IS NOT NULL`).
  3. Evidência física/endereço (`facadePhotoKey` ou `addressEvidenceKey`) — **o alfinete sozinho não basta**.
  4. Responsável com identidade pessoal verificada (`identity_verified` ativo em `verification_badges`) e contato verificado (`phone_verified`, `whatsapp_verified` ou `email_verified`).
  5. Revisão e aprovação humana administrativa (`POST /api/v1/admin/physical-verifications/{id}/review`).
- Aprovar uma filial **não** verifica outras filiais da mesma organização: na vitrine pública (`/dealers/[orgId]`), cada filial exibe individualmente se possui ou não o selo **Loja Física Verificada**.
