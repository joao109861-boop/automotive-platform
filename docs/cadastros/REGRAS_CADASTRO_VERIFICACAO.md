# REGRAS_CADASTRO_VERIFICACAO.md — Cadastro, Contatos, Verificações e Selos

**Última atualização:** 2026-12-12 (Marco 1)

## 1. Diretriz Central (Seção 0 e 5.3 — Revisão 02)
- **Eliminada** qualquer verificação documental empresarial e **proibido** criar selo `Empresa Verificada` ou equivalente.
- Permanecem exclusivamente:
  1. Confirmação de e-mail (`email_confirmed`);
  2. Confirmação de telefone (`phone_confirmed`);
  3. Verificação documental **pessoal** do responsável/usuário (`identity_verified`);
  4. Selo de vendedor verificado (`verified_seller`);
  5. Selo de **Loja Física Verificada** (`physical_store_verified`, Marco 2 — por existência física e localização de cada filial, nunca por documentos empresariais).
- **Nenhum pagamento concede verificação ou reputação.**

## 2. Cadastro do Usuário (`INDIVIDUAL` e base para demais perfis)
- Campos iniciais no registro: nome, e-mail, senha, país (`BR`/`PY`), telefone (`phone_e164`) e cidade (`city`), além do aceite dos termos.
- Os dados de contato ficam persistidos em `user_contact_profiles`.
- **OTP Sandbox (`NOTIFICATIONS_TEST_MODE=true`):**
  - `POST /api/v1/verifications/otp/request` gera código de 6 dígitos armazenado como hash SHA-256 em `user_verifications`, registra entrega simulada em `notification_outbox` e retorna `sandboxCodePreview` apenas em modo teste (sem envio real de e-mail/SMS).
  - `POST /api/v1/verifications/otp/confirm` valida o código e expiração, marca `email_confirmed_at` / `phone_confirmed_at` e emite o badge correspondente em `verification_badges`.

## 3. Verificação Documental Pessoal (`personal_identity`)
- **Opcional para anunciar** como Particular.
- **Obrigatória para enviar proposta financeira formal** (`POST /api/v1/offers` retorna `403` sem `identity_verified`).
- **Tipos de documento permitidos em `verification_documents`:**
  - `government_id_front`
  - `government_id_back`
  - `selfie_with_id`
- Qualquer submissão de documento empresarial (ex.: contrato social, CNPJ/RUC card, alvará) é rejeitada com HTTP `422`.
- Aprovação/rejeição/revogação é auditada em `audit_logs` e restrita ao perfil `admin` (`PLATFORM_ADMIN`), retornando `403` para contas não administrativas.
