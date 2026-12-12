# automotive-platform — Plataforma Automotiva Inteligente

Ecossistema automotivo modular para **Brasil e Paraguai** (português `pt-BR` e espanhol `es-PY`, moedas `BRL`, `PYG` e `USD`), construído em monorepo privado com **Next.js**, **FastAPI**, **Turso/libSQL**, **Drizzle ORM/Kit** e **Better Auth**.

> **Estado atual:** **Etapa 04 — Vehicle Master (Catálogo e Base Técnica Automotiva)** concluída localmente na branch `feature/etapa-04-vehicle-master` (com Etapas 01–03 integradas em `develop`), aguardando aprovação expressa do proprietário para avançar à **Etapa 05 — AutoStudio**.

### Rotas Disponíveis Localmente (`http://127.0.0.1:3000`)

- `/` — Home panorâmica do Design System (dados sintéticos, busca, atalhos, filtros, favoritos)
- `/catalog` — Catálogo Técnico Multi-Mercado (`BR`/`PY`/`JP`) com proveniência por campo e dados ausentes explícitos
- `/auth/register`, `/auth/login`, `/auth/forgot-password` — Cadastro progressivo, login Better Auth e reset sandbox
- `/app` — Central multi-perfil, ativação progressiva, criação de organizações e filiais
- `/app/vehicles` — Registro e consulta de unidades físicas permanentes (VIN/chassi mascarado)
- `/app/[area]` — Áreas exclusivas (`buyer`, `private-seller`, `independent-pro`, `dealer`, `workshop`, `parts-supplier`, `insurance-broker`, `admin`) com guard `403` no servidor
- `/design-system` — Biblioteca interativa de tokens WCAG AA, componentes e estados
- `/layouts/dealer`, `/layouts/pro`, `/layouts/dashboard` — Templates responsivos
- `/status` — Diagnóstico técnico da Etapa 01 (Web, FastAPI, Drizzle+libSQL, Better Auth JWKS)

---

## 1. Documentação Normativa e Guias

- Instruções permanentes para agentes: [`AGENTS.md`](AGENTS.md)
- Especificações oficiais (preservadas integralmente):
  - [`docs/implementation/01_Master_Product_Specification.md`](docs/implementation/01_Master_Product_Specification.md)
  - [`docs/implementation/02_Technical_Architecture_Implementation.md`](docs/implementation/02_Technical_Architecture_Implementation.md)
  - [`docs/implementation/03_Antigravity_Master_Prompt_Rev08_1.md`](docs/implementation/03_Antigravity_Master_Prompt_Rev08_1.md)
- Status e Matriz de Rastreabilidade: [`PROJECT_STATUS.md`](PROJECT_STATUS.md)
- ADRs e Pendências em Aberto: [`DECISIONS.md`](DECISIONS.md)
- Histórico de Mudanças: [`CHANGELOG.md`](CHANGELOG.md)
- Documentação Técnica em `docs/`:
  - [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md)
  - [`docs/business-rules/BUSINESS_RULES.md`](docs/business-rules/BUSINESS_RULES.md)
  - [`docs/database/DATABASE.md`](docs/database/DATABASE.md)
  - [`docs/api/API.md`](docs/api/API.md)
  - [`docs/design-system/DESIGN_SYSTEM.md`](docs/design-system/DESIGN_SYSTEM.md)
  - [`docs/ai/AI_AGENTS.md`](docs/ai/AI_AGENTS.md) e [`docs/ai/AI_PROVIDERS.md`](docs/ai/AI_PROVIDERS.md)
  - [`docs/integrations/INTEGRATIONS.md`](docs/integrations/INTEGRATIONS.md)
  - [`docs/deployment/DEPLOYMENT.md`](docs/deployment/DEPLOYMENT.md)
  - [`docs/SECURITY.md`](docs/SECURITY.md) | [`docs/TESTING.md`](docs/TESTING.md) | [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)

---

## 2. Pré-requisitos Validados (Windows 11 / Linux / macOS)

| Ferramenta | Versão validada | Observação |
|---|---|---|
| Node.js | `v25.9.0` | Compatível com Next.js 16.5.1, Drizzle e Playwright |
| pnpm | `12.29.0` | Gerenciador do monorepo (`pnpm-workspace.yaml`) |
| Python | `3.12.10` | Backend FastAPI e driver `libsql==0.1.11` |
| uv | `0.13.14` | Lockfile e ambiente virtual em `apps/api/.venv` |
| Git | `2.56.1` | Versionamento com fluxo `main` / `develop` / `feature/*` |

---

## 3. Portas e Execução Local (Windows PowerShell)

| Serviço | Porta padrão | URL |
|---|---|---|
| Web (`Next.js` + `Better Auth`) | `3000` | `http://127.0.0.1:3000` |
| API (`FastAPI` `/api/v1`) | `8000` | `http://127.0.0.1:8000` (Swagger: `/docs`) |

### Passo a passo executável

```powershell
# 1. Instalar dependências JS/TS e Python
pnpm install --frozen-lockfile
uv sync --directory apps/api --frozen

# 2. Configurar variáveis locais (sem versionar .env!)
Copy-Item .env.example .env

# 3. Aplicar migrations Drizzle no banco local (file:./.local/dev.db)
pnpm db:migrate

# 4. Iniciar backend FastAPI (Terminal 1)
pnpm dev:api

# 5. Iniciar frontend Next.js (Terminal 2)
pnpm dev:web
```

Também está disponível o atalho `powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1` para aplicar migrations e abrir instruções/janelas locais.

---

## 4. Comandos de Verificação e Testes

```powershell
# Lint (ESLint + Ruff)
pnpm lint
uv run --directory apps/api ruff check .

# Typecheck em todo o monorepo TypeScript
pnpm typecheck

# Testes unitários (Vitest + Pytest)
pnpm test:unit
uv run --directory apps/api pytest -v

# Contrato OpenAPI e Prova de Integração Drizzle -> libSQL -> FastAPI
pnpm test:contract
pnpm test:integration

# Build de produção Web + E2E Playwright (desktop 1440x900 e mobile 390x844)
pnpm build
pnpm test:e2e

# Verificação completa automatizada (todos os itens acima)
powershell -ExecutionPolicy Bypass -File .\scripts\verify-all.ps1
```

---

## 5. Como Obter Credenciais Externas (Quando Autorizado)

Nenhuma credencial externa é necessária para rodar a Etapa 01 localmente. Quando autorizado conectar serviços remotos:

1. **GitHub (Repositório Privado):** crie repositório privado no GitHub, conecte `git remote add origin <URL>` e envie branches `main` (protegida) e `develop` após revisão.
2. **Turso (libSQL Gerenciado):** crie conta gratuita em [turso.tech](https://turso.tech), execute `turso db create automotive-platform-dev` e `turso db tokens create automotive-platform-dev`, preenchendo `TURSO_DATABASE_URL` (`libsql://...`) e `TURSO_AUTH_TOKEN` no `.env` (mantendo ambientes `development`, `staging` e `production` separados).
3. **Vercel (Web e FastAPI independentes):** conecte dois projetos no mesmo repositório Git (Root Directory `apps/web` e `apps/api`), preencha variáveis de ambiente por ambiente e verifique os termos comerciais do plano antes de qualquer operação de negócio (Hobby não deve ser presumido para uso comercial).
4. **Better Auth:** gere `BETTER_AUTH_SECRET` forte via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
5. **IA / Arquivos / Mapas (Etapas futuras):** Gemini (`aistudio.google.com`), Groq (`console.groq.com`), Cloudflare R2 (Dashboard R2 API Tokens), Geoapify (`myprojects.geoapify.com`). Mantenha `AI_PAID_CALLS_ENABLED=false` até autorização explícita.
