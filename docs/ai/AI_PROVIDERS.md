# AI_PROVIDERS.md — Provedores de IA e Travas de Custo

- **Provedores aprovados:** Gemini (principal multimodal/texto) e Groq + Whisper (secundário/transcrição de voz) via AI Gateway Python.
- **Trava obrigatória ativa na Etapa 01:** `AI_PAID_CALLS_ENABLED=false` (exposto e verificado em `GET /api/v1/health`).
- **Política de testes:** suítes automatizadas nunca realizam chamadas reais ou pagas a provedores externos; utilizam exclusivamente fixtures sintéticas e mocks explícitos.
- **Privacidade:** documentos pessoais, placas integrais e apólices não devem ser enviados a provedores sem base legal, sanitização e aprovação prévia.
