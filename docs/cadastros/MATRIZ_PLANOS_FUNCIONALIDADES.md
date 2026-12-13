# MATRIZ_PLANOS_FUNCIONALIDADES.md — Planos Editáveis × Funcionalidades (Marco 2)

**Referência:** `PLANO_IMPLEMENTACAO_CADASTROS_AUTOMOTIVO.md` (Revisão 02 — Seção 15.2)

## 1. Separação de Responsabilidades
- **Perfis** definem o tipo de usuário na plataforma (`buyer`, `private_seller`, `independent_pro`, `dealer`, `workshop`, `autoparts`, `admin`).
- **RBAC Organizacional** define quem dentro de uma organização pode operar cada ação e em qual filial.
- **Matriz Planos × Funcionalidades** define quais recursos e quotas cada plano comercial libera ou restringe, parametrizada em banco de dados (sem hardcoding de limites em código).

## 2. Estrutura de Dados
- `features`: catálogo mestre de funcionalidades (`key`, `category`, nomes/descrições `pt-BR` e `es-PY`, `value_type`, `requires_verification`, `is_premium_flag`).
- `plan_features`: célula editável `(plan_code, feature_key)` com `access_mode`:
  - `included`, `excluded`, `quota`, `unlimited`, `addon`, `verification_required`, `premium`, `custom`, `future_disabled`.
- `plan_feature_versions`: histórico imutável de alterações com `version_number`, `previous_json`, `new_json`, `effective_policy` (`immediate | new_subscriptions_only | next_billing_cycle`), `changed_by_user_id` e `reason`.
- `add_on_products` e `subscription_add_ons`: produtos adicionais parametrizáveis por cota ou pacote.
- `usage_counters`: contadores periódicos de consumo por `(subject_type, subject_id, feature_key, period_key)`.

## 3. Perfis de Visibilidade e Controle Administrativo
- **Administração (`PLATFORM_ADMIN` — `/app/admin-console` e `/api/v1/admin/plans/matrix`):**
  - Acesso exclusivo para perfil `admin` ativo (`403` para demais usuários).
  - Filtros por perfil-alvo e categoria, edição de qualquer célula da matriz com justificativa (`reason`) e política de vigência, incremento automático de `version_number`, registro simultâneo em `plan_feature_versions` e `audit_logs`.
- **Visão Pública Comercial (`/plans` e `GET /api/v1/plans/matrix/public`):**
  - Exibe apenas células marcadas com `is_public_visible = 1`.
  - Nunca expõe `updated_by_user_id`, justificativas internas, `effective_policy` administrativa ou trilhas de auditoria.

## 4. Parametrização de Equipe Comercial e Fichas QR na Matriz
- **`commercial_sellers` (Equipe Comercial por Loja):** quota parametrizada pela matriz de planos, sem teto fixo hardcoded no cadastro de vendedores (`prof_basic`: quota `3`; `prof_plus`: quota `15`; `prof_full_premium` e `enterprise`: ilimitado).
- **`qr_commercial_sheets` (Fichas Comerciais & Impressão em Lote):** incluído nos planos profissionais para geração de modelos A4, A5, etiqueta 100×100 mm, QR individual PNG/SVG e PDF consolidado.
