# DEPLOYMENT.md — Estratégia Vercel, Ambientes e Workers

## 1. Deployments Independentes na Vercel

O monorepo possui dois pontos de entrada preparados para projetos independentes na Vercel (sem publicação executada na Etapa 01):
- **Web (`apps/web/vercel.json`):** projeto Next.js com `Root Directory = apps/web`, comando de instalação `pnpm install --frozen-lockfile` e build `pnpm --filter @automotive-platform/web build`.
- **API (`apps/api/vercel.json` e `apps/api/pyproject.toml`):** projeto Python/FastAPI com `Root Directory = apps/api` e `[tool.vercel] entrypoint = "app.main:app"`.

## 2. Restrições Importantes Antes de Staging/Produção

1. **Workers pesados fora da Vercel:** `services/media-worker-python`, `services/media-worker-node` e `services/background-jobs` não devem rodar como workers persistentes na Vercel; infraestrutura dedicada permanece em aberto.
2. **Plano Vercel:** não presumir que o plano Vercel Hobby é permitido para operação comercial; validar termos e limites antes de qualquer lançamento.
3. **Segregação de ambientes:** manter bancos Turso e buckets R2 distintos para `development`, `staging` e `production`.
4. **RPO/RTO e Backup/Restore:** definir e testar antes de dados reais (Etapa 12).
