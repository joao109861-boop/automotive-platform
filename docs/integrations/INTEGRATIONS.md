# INTEGRATIONS.md — Estado das Integrações Externas

| Integração | Estado Atual | Evidência / Observação |
|---|---|---|
| Turso / libSQL | **Remoto `dev` validado (`libsql://`)** | 32 tabelas migradas via Drizzle (`0000–0002`), seed fixture e `pnpm db:verify:remote` OK (com token rotacionado no `.env` local) |
| Better Auth JWT/JWKS | **Local + Vercel Preview validado (`/api/auth/jwks`)** | `EdDSA` / `Ed25519` com `BETTER_AUTH_SECRET` forte via Environment Variables (`ephemeralDevSecret: false`, `jwksKeyCount: 1`) |
| GitHub + GitHub Actions | **Repositório privado sincronizado** | `joao109861-boop/automotive-platform` (`main` e `develop`) + workflow `.github/workflows/ci.yml` |
| Vercel (Web + FastAPI) | **Preview técnico independente validado (`staging`)** | `automotive-platform-web.vercel.app` ↔ `automotive-platform-api.vercel.app` (`200 OK` em health, DB, JWKS, CORS e BFF; sem lançamento comercial) |
| Gemini / Groq / Whisper | **Pendente (Etapas 05/06+)** | Bloqueado por `AI_PAID_CALLS_ENABLED=false` |
| Cloudflare R2 | **Pendente (Etapa 05)** | Variáveis documentadas no `.env.example` |
| Geoapify + Leaflet | **Pendente (Etapa 03/06)** | Sem chave configurada |
| Pagamentos / E-mail (Resend) | **Pendente (Etapa 07)** | Flags `PAYMENTS_TEST_MODE=true` e `NOTIFICATIONS_TEST_MODE=true` |
