# TESTING.md — Estratégia e Suítes de Testes

## Camadas de Testes (Etapa 01)

| Camada | Ferramenta | Escopo | Comando |
|---|---|---|---|
| Lint JS/TS | ESLint 9 (`eslint-config-next`) | `apps/web` e regras React 19 | `pnpm lint` |
| Lint Python | Ruff | `apps/api` (`E,F,I,B,UP`) | `uv run --directory apps/api ruff check .` |
| Tipagem | TypeScript (`tsc --noEmit`) | Todos os 9 pacotes/apps TS | `pnpm typecheck` |
| Unitários TS | Vitest (`--project unit`) | `validation`, `database`, `authentication`, `web` | `pnpm test:unit` |
| Unitários + DB Python | Pytest | Health, FK, rollback, concorrência, JWT/JWKS, OpenAPI | `uv run --directory apps/api pytest -v` |
| Contrato | Vitest (`--project contract`) | Sincronia `openapi.json` vs `app.openapi()` | `pnpm test:contract` |
| Integração Cross-Stack | Vitest (`--project integration`) | Drizzle migrate → FastAPI HTTP → leitura Drizzle TS | `pnpm test:integration` |
| E2E Browser | Playwright (Chromium) | Desktop (`1440x900`) & Mobile (`390x844`), JWKS, `pt-BR`/`es-PY`, screenshots | `pnpm test:e2e` |

## Regras Invioláveis

- Nunca apagar ou afrouxar assertions para forçar aprovação.
- Usar apenas dados sintéticos e mocks identificados; zero chamadas pagas de IA ou disparos reais.
