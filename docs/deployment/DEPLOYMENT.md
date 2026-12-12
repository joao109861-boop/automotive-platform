# DEPLOYMENT.md — Estratégia GitHub, Turso (`dev`) e Vercel (`Preview`)

## 1. Arquitetura de Ambientes (Sem Produção na Fase Atual)

Este repositório usa **dois projetos independentes na Vercel** conectados ao mesmo repositório privado no GitHub (`automotive-platform`), compartilhando um banco **Turso Cloud `dev`** exclusivamente para validação técnica/preview com dados sintéticos:

- **Web (`apps/web/vercel.json`):** projeto Next.js com `Root Directory = apps/web`, `installCommand = pnpm install --frozen-lockfile` e `buildCommand = pnpm --filter @automotive-platform/web build`.
- **API (`apps/api/vercel.json` e `apps/api/pyproject.toml`):** projeto Python/FastAPI com `Root Directory = apps/api`, runtime Python `3.12` via `uv.lock` e `[tool.vercel] entrypoint = "app.main:app"`.

> **Regra obrigatória:** Nunca publicar em produção comercial, habilitar chamadas pagas de IA ou enviar e-mails/mensagens reais sem autorização expressa.

---

## 2. Passo a Passo — GitHub (Repositório Privado)

1. No painel web do GitHub, criar um repositório **privado e vazio** (sem `README`, `.gitignore` ou licença) chamado `automotive-platform`.
2. Conectar e enviar `main` e `develop`:
   ```bash
   git remote add origin https://github.com/<seu-usuario>/automotive-platform.git
   git push -u origin main develop
   ```
3. Conferir na aba **Actions** do repositório que o workflow `.github/workflows/ci.yml` executou e passou integralmente em `ubuntu-latest`.

---

## 3. Passo a Passo — Turso Cloud (`dev`)

1. No painel web do Turso, criar o banco gratuito `automotive-platform-dev`.
2. Gerar um token de acesso (`Read & Write`) para esse banco.
3. No computador local, copiar `.env.example` para `.env` (arquivo ignorado pelo Git — **nunca commitar**) e preencher:
   ```dotenv
   TURSO_DATABASE_URL=libsql://<db-org>.turso.io
   TURSO_AUTH_TOKEN=<seu-token-dev>
   ```
4. Aplicar as migrations Drizzle (`0000`, `0001`, `0002`), popular o catálogo fixture e validar a prova remota:
   ```bash
   pnpm db:migrate
   pnpm db:seed:catalog
   pnpm db:verify:remote
   ```

---

## 4. Passo a Passo — Vercel (2 Projetos Independentes de Preview Técnico)

### Projeto 1 — Backend API (`automotive-platform-api`)
- **Import Git Repository:** selecionar o repositório privado `automotive-platform`.
- **Root Directory:** `apps/api` (Framework Preset: `FastAPI` / Python automático via `pyproject.toml`).
- **Environment Variables (Preview / Development):**

| Variável | Valor recomendado (Preview técnico) |
| --- | --- |
| `APP_ENV` | `staging` |
| `TURSO_DATABASE_URL` | `libsql://<db-org>.turso.io` |
| `TURSO_AUTH_TOKEN` | `<seu-token-dev>` |
| `AUTH_ISSUER` | `https://<dominio-preview-web>.vercel.app` |
| `AUTH_AUDIENCE` | `automotive-platform-api` |
| `AUTH_JWKS_URL` | `https://<dominio-preview-web>.vercel.app/api/auth/jwks` |
| `CORS_ORIGINS` | `https://<dominio-preview-web>.vercel.app` |
| `AUTH_REQUIRE_ACTIVE_SESSION` | `true` |
| `AI_PAID_CALLS_ENABLED` | `false` |
| `NOTIFICATIONS_TEST_MODE` | `true` |
| `PAYMENTS_TEST_MODE` | `true` |

### Projeto 2 — Frontend Web + Better Auth (`automotive-platform-web`)
- **Import Git Repository:** selecionar o mesmo repositório privado `automotive-platform`.
- **Root Directory:** `apps/web` (Framework Preset: `Next.js`).
- **Environment Variables (Preview / Development):**

| Variável | Valor recomendado (Preview técnico) |
| --- | --- |
| `APP_ENV` | `staging` |
| `TURSO_DATABASE_URL` | `libsql://<db-org>.turso.io` |
| `TURSO_AUTH_TOKEN` | `<seu-token-dev>` |
| `BETTER_AUTH_SECRET` | `<chave-aleatoria-64-hex>` |
| `BETTER_AUTH_URL` | `https://<dominio-preview-web>.vercel.app` |
| `AUTH_ISSUER` | `https://<dominio-preview-web>.vercel.app` |
| `AUTH_AUDIENCE` | `automotive-platform-api` |
| `AUTH_TRUSTED_ORIGINS` | `https://<dominio-preview-web>.vercel.app` |
| `API_BASE_URL` | `https://<dominio-preview-api>.vercel.app` |
| `NEXT_PUBLIC_API_BASE_URL` | `https://<dominio-preview-api>.vercel.app` |
| `NOTIFICATIONS_TEST_MODE` | `true` |

> Após os dois primeiros deploys gerarem suas URLs `*.vercel.app`, preencher `AUTH_ISSUER`, `AUTH_JWKS_URL`, `CORS_ORIGINS`, `BETTER_AUTH_URL`, `AUTH_TRUSTED_ORIGINS` e `API_BASE_URL` com os domínios exatos e disparar um **Redeploy** nos dois projetos.

---

## 5. Restrições Importantes Antes de Staging Comercial / Produção

1. **Workers pesados fora da Vercel:** `services/media-worker-python`, `services/media-worker-node` e `services/background-jobs` não devem rodar como workers persistentes na Vercel; infraestrutura dedicada permanece em aberto.
2. **Plano Vercel:** não presumir que o plano Vercel Hobby é permitido para operação comercial; validar termos e limites antes de qualquer lançamento.
3. **Segregação de ambientes:** manter bancos Turso e buckets R2 distintos para `development`, `staging` e `production`.
4. **RPO/RTO e Backup/Restore:** definir e testar antes de dados reais (Etapa 12).
