# AGENTS.md — Instruções Permanentes para Agentes de Desenvolvimento

Este arquivo contém as regras operacionais permanentes para todos os agentes de IA e desenvolvedores que atuarem no projeto **Plataforma Automotiva Inteligente** (`automotive-platform`).

---

## 1. Documentos Normativos (Leitura Obrigatória Antes de Qualquer Tarefa)

Antes de planejar ou implementar qualquer alteração, consulte integralmente:

1. [`docs/implementation/01_Master_Product_Specification.md`](docs/implementation/01_Master_Product_Specification.md) — Autoridade para funcionalidades, regras comerciais (Brasil & Paraguai), perfis e identidade visual.
2. [`docs/implementation/02_Technical_Architecture_Implementation.md`](docs/implementation/02_Technical_Architecture_Implementation.md) — Autoridade para arquitetura aprovada, contratos, modelo lógico, segurança, testes e critérios de aceitação das 12 etapas.
3. [`docs/implementation/03_Antigravity_Master_Prompt_Rev08_1.md`](docs/implementation/03_Antigravity_Master_Prompt_Rev08_1.md) — Protocolo de execução, governança, portões de aprovação e formato obrigatório de relatório.

Consulte também na raiz e em `docs/`:
- [`PROJECT_STATUS.md`](PROJECT_STATUS.md) — Estado atual das etapas, matriz de rastreabilidade e bloqueios.
- [`DECISIONS.md`](DECISIONS.md) — ADRs (Decisões Arquiteturais) e pendências comerciais/técnicas em aberto.
- [`CHANGELOG.md`](CHANGELOG.md) — Histórico de entregas por etapa.

---

## 2. Restrições Invariáveis de Arquitetura e Produto

- **Arquitetura:** Monólito modular com frontend e API desacoplados + workers auxiliares para mídia pesada. Não criar microsserviços por módulo nesta fase.
- **Stack aprovada (não substituir sem ADR e autorização expressa do proprietário):**
  - Web: Next.js + React + TypeScript + Tailwind CSS + `next-intl` (`pt-BR`, `es-PY`).
  - API: FastAPI separado (Python 3.12, Pydantic v2, `uv`, Ruff, Pytest).
  - Banco: Turso / libSQL (`file:` local em desenvolvimento/testes; `libsql://` remoto quando autorizado).
  - Migrations / ORM: **Drizzle ORM + Drizzle Kit em TypeScript como fonte única de DDL**. FastAPI usa `libsql` com consultas estritamente parametrizadas e **nunca** cria um segundo mecanismo de migrations (proibido Alembic).
  - Autenticação: Better Auth no Node.js/Next.js com adaptador Drizzle + plugin JWT/JWKS; FastAPI valida tokens stateless via JWKS (algoritmos permitidos `EdDSA`, `RS256`, `ES256`, validando `exp`, `iss`, `aud`, `sub`).
  - IA: AI Gateway em Python com Gemini (principal) e Groq/Whisper (secundário/voz); manter `AI_PAID_CALLS_ENABLED=false` em testes e desenvolvimento sem autorização.
  - Imagens (Etapa 05+): Rembg + OpenCV (Python) e Sharp (Node.js) em workers dedicados fora do runtime da Vercel; Cloudflare R2 (bucket privado para originais, público apenas para derivados aprovados e anonimizados).
  - Mapas: Leaflet + Geoapify.
  - Mobile: React Native + Expo (`apps/mobile`) após validação Web/PWA.
  - Qualidade e Deploy: GitHub monorepo privado, Vitest, Pytest, Playwright, GitHub Actions, Vercel (Web e FastAPI independentes).
- **Regras de negócio invioláveis:**
  - Países: Brasil e Paraguai; idiomas `pt-BR` e `es-PY`; moedas `BRL`, `PYG` e `USD` armazenadas em **unidade monetária mínima inteira** preservando moeda original e taxa/data de conversão.
  - Veículo físico é entidade permanente distinta de anúncio, proprietário e configuração técnica.
  - Mesa de negócios apenas recebimento de ofertas com limiar privado; sem contraproposta estruturada, leilão, aceite automático ou custódia de pagamento do veículo/peça pela plataforma.
  - Venda concretizada por declaração do vendedor (não tratar como transação comprovada).
  - AutoStudio: preservar originais privadas intactas, ocultar placa em derivados públicos, nunca remover defeitos reais/riscos/amassados, bloquear múltiplos veículos no mesmo anúncio e exigir aprovação do anunciante antes de publicar.
  - Autopeças: sem gestão de estoque e sem recomendações/avaliações públicas; leads distribuídos a todos os parceiros regionais compatíveis autorizados.
  - Seguros: Modelo B com corretora habilitada parceira; não emitir apólice ou assumir risco pela IA.
  - Gestão de frotas: **excluída**. Locação, desmanches e marketplace transacional de peças: **FUT** (não implementar antecipadamente).

---

## 3. Sequência Obrigatória das 12 Etapas (Fase 1) e Portões de Aprovação

1. **Etapa 01 — Fundação Tecnológica** *(Entregue nesta branch para aprovação)*
2. **Etapa 02 — Identidade Visual (Design System)**
3. **Etapa 03 — Autenticação e Perfis (Better Auth, Organizações, Permissões)**
4. **Etapa 04 — Vehicle Master (Catálogo Técnico)**
5. **Etapa 05 — AutoStudio (Fotografias, Showroom, Moderação, Pré-venda)**
6. **Etapa 06 — Marketplace (Busca, Voz, Anúncios, Comparador)**
7. **Etapa 07 — Comercialização (Assinaturas, Ofertas, Permutas, Lojas, Chat, Créditos)**
8. **Etapa 08 — AutoGarage e AutoService (Passaporte, Manutenção, Oficinas)**
9. **Etapa 09 — AutoParts Connect**
10. **Etapa 10 — AutoInsurance**
11. **Etapa 11 — Inteligência Comercial (Dashboards, Reputação, Pontos, Recalls, Custos IA)**
12. **Etapa 12 — Homologação (E2E, Segurança, Backup/Restore, PWA, Vercel Staging)**

**Regra de Portão:** É proibido iniciar qualquer etapa sem aprovação expressa do proprietário após a entrega e validação da etapa anterior. Nunca antecipar F2 ou FUT.

---

## 4. Protocolo de Trabalho e Convenções do Repositório

- **Idiomas:** Código, schema de banco, endpoints REST `/api/v1/*`, commits e identificadores em **inglês**; documentação (`AGENTS.md`, `README.md`, `docs/*`, relatórios) em **português (`pt-BR`)**; interface de usuário traduzida em `pt-BR` e `es-PY`.
- **Fluxo Git:**
  - `main`: estável (nunca fazer merge direto ou push para produção sem aprovação expressa).
  - `develop`: integração.
  - `feature/<nome>` ou `fix/<nome>`: todo desenvolvimento ocorre em branch dedicada.
- **Ciclo por tarefa:** Planejar → Implementar → Testar → Debug → Documentar → Entregar.
- **Contrato de API:** FastAPI OpenAPI (`packages/api-client/openapi.json`) é o contrato canônico. Sempre atualizar e regenerar `packages/api-client/src/generated.ts` via `pnpm openapi:generate` e validar com `pnpm test:contract`.
- **Política de Testes e Segurança:**
  - Nunca desabilitar testes, linters ou checagens de segurança para passar CI.
  - Usar fixtures sintéticas e mocks explícitos em testes; nunca chamar IA paga (`AI_PAID_CALLS_ENABLED=false`), enviar mensagens reais (`NOTIFICATIONS_TEST_MODE=true`) ou cobrar valores reais (`PAYMENTS_TEST_MODE=true`).
  - Nunca versionar `.env`, chaves, tokens ou arquivos `.db` locais no Git.
  - Critérios bloqueadores: vazamento de segredos/PII, falha de isolamento multi-tenant (IDOR), cobrança duplicada, publicação sem aprovação, placa exposta, mascaramento de defeito, dados inventados pela IA.

---

## 5. Formato Obrigatório de Relatório ao Final de Cada Etapa

Toda entrega de etapa deve encerrar com o bloco padronizado da Seção 9 de `03_Antigravity_Master_Prompt_Rev08_1.md` (`ETAPA`, `STATUS`, `BASELINE`, `REQUISITOS ATENDIDOS`, `ARQUIVOS CRIADOS/MODIFICADOS`, `DECISÕES E HIPÓTESES`, `MIGRATIONS`, `TESTES EXECUTADOS`, `TESTES NÃO EXECUTADOS`, `EVIDÊNCIAS`, `INTEGRAÇÕES`, `CUSTOS E LIMITES`, `RISCOS E BLOQUEIOS`, `COMO VALIDAR MANUALMENTE`, `PRÓXIMA ETAPA PROPOSTA`, `APROVAÇÃO NECESSÁRIA`).
