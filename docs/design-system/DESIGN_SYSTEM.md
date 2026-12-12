# DESIGN_SYSTEM.md — Identidade Visual Cinza Grafite & Laranja (Etapa 02)

## 1. Tokens Oficiais (`packages/design-tokens`)

| Token | Hex | Par Validado | Ratio WCAG | Nível |
|---|---|---|---|---|
| `--ap-bg-canvas` | `#121416` | `#F4F5F7` | `16.93:1` | AAA |
| `--ap-bg-nav` | `#1C1F23` | `#F4F5F7` | `15.16:1` | AAA |
| `--ap-bg-card` | `#282C31` | `#F4F5F7` | `12.88:1` | AAA |
| `--ap-text-secondary` | `#969DA6` | `#282C31` | `5.13:1` | AA |
| `--ap-accent-action` | `#FF6B00` | `#121416` (`--ap-accent-foreground`) | `6.47:1` | AA+ |
| `--ap-accent-highlight` | `#FF9140` | `#121416` | `8.24:1` | AAA |

- **Tipografia:** `Inter` (corpo e UI) + `Manrope` (títulos), carregadas via `next/font/google`, com `tabular-nums` em preços, quilometragem, KPIs e tabelas.
- **Contraste em Lojas Próprias:** `pickAccessibleForeground(bgHex)` calcula automaticamente `#121416` ou `#F4F5F7` sobre cores personalizadas para manter contraste AA.

## 2. Biblioteca de Componentes (`apps/web/src/components/ui/`)

- `Button` (`primary`, `secondary`, `outline`, `ghost`, `danger`, `loading`, foco `#FF9140`)
- `Badge` (`default`, `accent`, `ok`, `warning`, `error`, `synthetic`)
- `Card` (`CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`)
- `Input`, `Select`, `Checkbox` (com `label`, `aria-invalid`, `aria-describedby`, `role="alert"`)
- `Dialog` (modal `role="dialog"` / `aria-modal="true"`, fecha com `Escape` e clique externo)
- `Drawer` (gaveta responsiva mobile para navegação, filtros e sidebar)
- `Tabs` (navegação por teclado com `ArrowLeft` / `ArrowRight`)
- `SkeletonCard`, `EmptyState`, `ErrorState`
- `DataTable` (busca instantânea, ordenação por coluna, `tabular-nums`, estado vazio)
- `VehicleCard` (imagem 16:10, moeda `BRL`/`PYG`/`USD`, ano, km, local, permuta, favorito `aria-pressed`, selo `Demo sintético`)
- `KpiCard` (exibe valor ou estado explícito `Sem dados`)

## 3. Rotas Entregues na Etapa 02

- `/`: Home panorâmica (banner escuro em estúdio, busca + fallback microfone, 6 atalhos, filtros desktop/mobile, vitrine sintética)
- `/design-system`: catálogo interativo de tokens, auditoria WCAG, componentes e estados
- `/layouts/dealer`: template de Loja Própria (sem selo de verificação indevido, seletor de cor WCAG)
- `/layouts/pro`: template de Vendedor Independente PRO (sem simular endereço físico de loja)
- `/layouts/dashboard`: template de Dashboard responsivo (`Recharts`, sidebar + drawer, toggle `Exemplo sintético` vs `Estado real (Sem dados)`)
- `/status`: painel técnico da Etapa 01 preservado integralmente
