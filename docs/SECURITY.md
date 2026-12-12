# SECURITY.md — Controles de Segurança e Privacidade

## Controles Implementados na Etapa 01

1. **Segredos fora do código e do Git:** `.gitignore` bloqueia `.env`, `.env.*` (exceto `.env.example`) e `.local/*.db`; o workflow CI verifica ausência de `.env` e padrões de chaves privadas.
2. **Autenticação JWT/JWKS estrita:**
   - `packages/authentication` exige `BETTER_AUTH_SECRET` (>= 32 caracteres) em `production` (sem fallback).
   - `apps/api/app/core/security.py` aceita apenas algoritmos assimétricos `EdDSA`, `RS256` e `ES256`, rejeitando `HS256`/`none`, tokens expirados ou com `iss`/`aud` divergentes.
3. **Consultas SQL parametrizadas e FK obrigatória:** `apps/api` usa exclusivamente binding posicional `?` e `PRAGMA foreign_keys = ON`.
4. **Logs sanitizados:** `apps/api/app/core/logging.py` mascara chaves sensíveis (`authorization`, `cookie`, `token`, `secret`, `password`, `api_key`) e registra `correlation_id`.
5. **CORS restrito:** allowlist configurável via `CORS_ORIGINS` (padrão `http://localhost:3000,http://127.0.0.1:3000`).
6. **Travas de ambiente de teste:** `AI_PAID_CALLS_ENABLED=false`, `NOTIFICATIONS_TEST_MODE=true`, `PAYMENTS_TEST_MODE=true`.

## Controles Previstos nas Etapas Subsequentes

- Isolamento multi-tenant e testes IDOR por organização/filial (Etapa 03).
- Rate limiting, proteção SSRF/EXIF/malware e moderação no pipeline de mídia (Etapa 05).
- Revisão jurídica LGPD (Brasil) e legislação do Paraguai antes da homologação final (Etapa 12).
