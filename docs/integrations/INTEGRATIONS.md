# INTEGRATIONS.md — Estado das Integrações Externas

| Integração | Estado na Etapa 01 | Evidência / Observação |
|---|---|---|
| Turso / libSQL | **Local compatível (`file:./.local/dev.db`)** | Remoto (`libsql://`) pendente de URL e auth token |
| Better Auth JWT/JWKS | **Real local (`/api/auth/jwks`)** | Validado por Vitest, Pytest e Playwright |
| GitHub + GitHub Actions | **Local + workflow YAML pronto** | Repositório remoto privado pendente de criação/push |
| Vercel (Web + FastAPI) | **Configs prontos (`vercel.json`)** | Sem deploy/staging/produção publicados |
| Gemini / Groq / Whisper | **Pendente (Etapas 05/06+)** | Bloqueado por `AI_PAID_CALLS_ENABLED=false` |
| Cloudflare R2 | **Pendente (Etapa 05)** | Variáveis documentadas no `.env.example` |
| Geoapify + Leaflet | **Pendente (Etapa 03/06)** | Sem chave configurada |
| Pagamentos / E-mail (Resend) | **Pendente (Etapa 07)** | Flags `PAYMENTS_TEST_MODE=true` e `NOTIFICATIONS_TEST_MODE=true` |
