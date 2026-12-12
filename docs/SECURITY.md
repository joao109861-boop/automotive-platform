# SECURITY.md — Controles de Segurança e Privacidade

## Controles Implementados (Etapas 01–03)

1. **Segredos fora do código e do Git:** `.gitignore` bloqueia `.env`, `.env.*` (exceto `.env.example`) e `.local/*.db`; o workflow CI verifica ausência de `.env` e padrões de chaves privadas.
2. **Autenticação Better Auth + JWT/JWKS estrita:**
   - `packages/authentication` exige `BETTER_AUTH_SECRET` (>= 32 caracteres) em `production` (sem fallback).
   - Cookies de sessão gerenciados pelo Better Auth; frontend **nunca** armazena JWT em `localStorage` (chamadas ao FastAPI passam pelo BFF Next.js `/api/identity/*` e Server Components via `getSessionAndJwtFromHeaders`).
   - `apps/api/app/core/security.py` aceita apenas algoritmos assimétricos `EdDSA`, `RS256` e `ES256`, exige `exp`, `iss`, `aud`, `sub` e verifica sessão ativa na tabela `session` (`require_active_user`) garantindo revogação imediata após logout.
3. **RBAC, Privilégio Administrativo e Isolamento Multi-Tenant (IDOR):**
   - Nenhuma permissão ou role enviada pelo cliente (header/body) é aceita.
   - Auto-ativação do perfil `admin` bloqueada com `HTTP 403`.
   - Acesso a organizações, filiais e membros valida vínculo ativo na tabela `memberships` (`403` entre tenants diferentes).
   - Verificação de loja física (`dealer`) exige `commercial_address` preenchido e ação exclusiva de `admin` (`422` se ausente).
   - Tentativas negadas são gravadas em `audit_logs` (`auth.access_denied`).
4. **Consultas SQL parametrizadas e FK obrigatória:** `apps/api` usa exclusivamente binding posicional `?` e `PRAGMA foreign_keys = ON`.
5. **Logs sanitizados e travas de teste:** `AI_PAID_CALLS_ENABLED=false`, `NOTIFICATIONS_TEST_MODE=true` (reset de senha capturado em outbox sandbox em memória), `PAYMENTS_TEST_MODE=true`.

## Controles Previstos nas Etapas Subsequentes

- Rate limiting em produção, proteção SSRF/EXIF/malware e moderação no pipeline de mídia (Etapa 05).
- Revisão jurídica LGPD (Brasil) e legislação do Paraguai antes da homologação final (Etapa 12).
