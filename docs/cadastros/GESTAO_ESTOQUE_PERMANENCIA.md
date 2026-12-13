# GESTAO_ESTOQUE_PERMANENCIA.md — Estoque, Ciclos e Métricas de Permanência (Marco 3)

**Referência:** `PLANO_IMPLEMENTACAO_CADASTROS_AUTOMOTIVO.md` (Revisão 02 — Seção 9.1, 9.2 e 9.3)

## 1. Separação Estrita entre Estoque Físico, Anúncio e Venda
Cada ativo em estoque representa uma unidade física individual (`vehicles.id`) em ciclo comercial (`inventory_periods`), não um anúncio público:
- `stock_entry_at`: data/hora UTC efetiva de entrada no estoque comercial.
- `stock_exit_at`: data/hora UTC efetiva de saída física/comercial (`NULL` enquanto o ativo permanece em estoque).
- `exit_reason`: `sale`, `return`, `withdrawal`, `transfer`, `other`.
- `stock_status`: `in_stock`, `reserved`, `sold`, `returned`, `withdrawn`, `transferred`.
- `listing_published_at`: data de publicação do anúncio, independente do estoque (entrada anterior à publicação nunca reduz a idade do estoque).
- `sale_at`: data da venda declarada, independente da saída física.

## 2. Regras de Integridade e Movimentações (`inventory_movements`)
1. **Saída anterior à entrada (`422`):** `stock_exit_at < stock_entry_at` é rejeitado no backend.
2. **Conflito simultâneo (`422`):** não é permitido manter dois ciclos abertos (`stock_exit_at IS NULL`) para a mesma unidade física na mesma organização (ou mesmo autônomo).
3. **Reserva e despublicação:** marcar um ativo como `reserved` ou despublicar um anúncio **não** preenche `stock_exit_at`.
4. **Venda declarada vs saída física:** `POST /api/v1/inventory/sales` registra `sales_records` e preenche `sale_at`; só preenche `stock_exit_at` quando `confirmPhysicalExit = true` é explicitamente informado.
5. **Reentrada com novo ciclo:** após encerramento (`sold`, `returned`, `withdrawn`), uma nova entrada cria novo registro em `inventory_periods` (`cycle_number = max + 1`) preservando integralmente o histórico anterior.
6. **Transferência atômica entre filiais:** encerra o ciclo na filial de origem com `exit_reason = 'transfer'` e abre novo ciclo na filial de destino mantendo `origin_cycle_id`. Na visão consolidada da organização, a transferência **não** conta como venda nem duplica o estoque ativo, preservando a permanência desde `origin_cycle_id`.
7. **Registro retroativo:** entradas com mais de 24h retroativas exigem justificativa (`retroactiveReason`) e gravam trilha de auditoria.
8. **Estoque de terceiros (`consigned`, `intermediated`, `shared`):** exige referência de autorização válida (`thirdPartyAuthorizationRef` não expirada) e segrega capital imobilizado de estoque próprio (`owned`) vs consignado (`consigned`).

## 3. Fórmulas Determinísticas de Permanência (24h em UTC)
- `elapsed_hours = (ref_utc - entry_utc).total_seconds() / 3600`
- `elapsed_days = elapsed_hours / 24` (ex.: `2026-12-01T10:00:00Z` -> `2026-12-11T10:00:00Z` = `240.0`h = `10.0` dias).
- **Permanência média dos vendidos:** soma das durações dos ciclos encerrados exclusivamente com `exit_reason = 'sale'` / quantidade desses ciclos (visão consolidada usa desde `origin_cycle_id`).
- **Permanência média do estoque atual:** média das idades dos ciclos com `stock_exit_at IS NULL` na data de referência.
- **Ausência de registros:** retorna `null` e flag `insufficientSoldData` / `insufficientActiveData` (nunca `0.0` artificial).
- **Faixas configuráveis de Aging:** `0–30`, `31–60`, `61–90`, `90+` dias (limites configuráveis via parâmetros de consulta).
