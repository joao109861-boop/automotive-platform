# HIERARQUIA_USUARIOS.md — Organograma e Regras de Supervisão (Marco 2)

**Referência:** `PLANO_IMPLEMENTACAO_CADASTROS_AUTOMOTIVO.md` (Revisão 02 — Seção 7.1)

## 1. Separação entre Hierarquia Organizacional e RBAC
- A tabela `hierarchy_links` armazena apenas a relação de supervisão (`subordinate_membership_id -> supervisor_membership_id`) dentro de uma organização (`organization_id`).
- Alterar ou remover o superior hierárquico de um membro **nunca** altera seus cargos ou permissões RBAC (`org_member_roles` / `org_role_permissions`), e vice-versa.

## 2. Invariantes de Integridade do Organograma
1. **Sem autorreferência (`422`):** um membro não pode ser definido como superior de si mesmo.
2. **Sem ciclos (`422` `hierarchy_cycle_detected`):** ao vincular `subordinate -> supervisor`, o backend percorre todos os ancestrais de `supervisor`; se encontrar `subordinate`, a operação é bloqueada antes de qualquer persistência.
3. **Isolamento multi-tenant (`403`):** `subordinate_membership_id` e `supervisor_membership_id` devem pertencer à mesma `organization_id` e estar com status `active`.
4. **Revogação limpa:** ao revogar o acesso de um membro (`DELETE /api/v1/organizations/{org_id}/members/{membership_id}`), seus subordinados diretos são promovidos para o superior anterior (ou `null` quando era raiz), e o vínculo do membro revogado é encerrado imediatamente.

## 3. Proteção ao Último Proprietário Ativo
- Toda organização possui pelo menos um membro ativo vinculado ao cargo de sistema `owner`.
- Tentar revogar, desativar ou remover o cargo `owner` do último proprietário ativo retorna `422` (`last_owner_protected`) e grava tentativa bloqueada ou evita mutação inconsistente.

## 4. Auditoria
- Toda criação/alteração de cargo, inclusão/alteração/revogação de membro e alteração de vínculo hierárquico gera registro em `audit_logs` com `actor_user_id`, `organization_id`, `action`, `resource_type`, `resource_id` e `metadata_json`.
