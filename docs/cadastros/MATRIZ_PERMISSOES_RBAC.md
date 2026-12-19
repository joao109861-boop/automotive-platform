# MATRIZ_PERMISSOES_RBAC.md — Cargos Iniciais, Personalizados e RBAC (Marco 2)

**Referência:** `PLANO_IMPLEMENTACAO_CADASTROS_AUTOMOTIVO.md` (Revisão 02 — Seções 7.1 e 7.2)

## 1. Catálogo de Permissões Organizacionais
| Chave | Finalidade |
| --- | --- |
| `org.view` | Visualizar estrutura e resumo da organização |
| `org.manage_settings` | Alterar configurações gerais da organização |
| `org.manage_branches` | Criar/editar filiais e confirmar localização no mapa |
| `org.manage_roles` | Criar, editar e desativar cargos personalizados |
| `org.manage_members` | Convidar/adicionar, editar escopo e revogar membros |
| `org.manage_hierarchy` | Definir vínculos de supervisão no organograma |
| `org.view_audit` | Consultar trilha de auditoria organizacional |
| `inventory.view` | Consultar estoque da organização/filial |
| `inventory.manage` | Movimentar e editar veículos em estoque |
| `listings.publish` | Publicar anúncios dentro do escopo autorizado |
| `listings.manage_all` | Gerir/encerrar todos os anúncios da organização |
| `leads.view` | Visualizar leads atribuídos ao escopo |
| `leads.manage` | Redistribuir e tratar leads |
| `offers.respond` | Responder propostas comerciais recebidas |
| `finance.view` | Consultar indicadores financeiros e faturamento |
| `finance.manage` | Gerir pagamentos, planos e finanças da organização |
| `verification.submit_branch` | Enviar solicitação de verificação física de filial |
| `sellers.view` | Consultar vendedores da Equipe Comercial e seus indicadores |
| `sellers.manage` | Cadastrar, editar, inativar, convidar e transferir veículos entre vendedores |

## 2. Cargos Iniciais Seeded por Organização
- **`owner` (Proprietário, rank 100, sistema):** todas as 19 permissões do catálogo (inclui `sellers.view` e `sellers.manage`).
- **`admin` (Administrador, rank 80, sistema):** gestão operacional, cargos, membros, hierarquia, filiais, auditoria, estoque, anúncios, leads, ofertas, verificação física e Equipe Comercial (`sellers.view`, `sellers.manage`) — sem `org.manage_settings` e sem `finance.manage`.
- **`manager` (Gerente, rank 60, sistema):** operação de filial (`org.view`, `inventory.*`, `listings.*`, `leads.*`, `offers.respond`, `verification.submit_branch`, `sellers.view`, `sellers.manage`).
- **`finance` (Financeiro, rank 50, sistema):** `org.view`, `finance.view`, `finance.manage`.
- **`seller` (Vendedor, rank 40, sistema):** `org.view`, `inventory.view`, `listings.publish`, `leads.view`, `offers.respond`, `sellers.view`.

## 3. Cargos Personalizados e Regras de Segurança
- Tabelas: `org_custom_roles`, `org_role_permissions`, `org_member_roles`, `member_scopes`.
- **Anti-escalonamento de privilégio (`403` `privilege_escalation_blocked`):** nenhum membro (exceto `owner` ativo) pode criar/editar cargo nem atribuir conjunto de cargos que conceda uma permissão que o próprio ator não possua efetivamente.
- **Prévia de permissões efetivas (`POST .../hierarchy/preview-effective-permissions`):** calcula em tempo real a união das permissões dos cargos selecionados, o escopo (`organization` vs `branch`) e sinaliza possível escalonamento antes de persistir.
- **Revogação imediata:** ao remover um cargo ou revogar um membro, o cálculo de acesso no backend passa a negar novas requisições imediatamente sem depender de re-login.
