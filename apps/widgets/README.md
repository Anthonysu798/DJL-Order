# apps/widgets

MCP Apps widgets (specs/06 §8), each built to one self-contained HTML file that the MCP server serves as a `ui://` resource.

```
src/host/        MCP Apps bridge: ext-apps App + quiet postMessage transport, HostBridge, useHost
src/payloads/    structuredContent types (from @maple/contracts, type-only) and tolerant guards
src/format/      time, countdown and distance display (money is formatCents from @maple/i18n)
src/theme/       tokens.css (copy of packages/ui tokens) + widget.css
src/controls/    Button, IconButton, Stepper, Skeleton/Notice/Error states, Hugeicons wrapper
src/pay/         the saved card's Pay button: one tap, asked again with the same code until known (06 §5.9b)
src/shell/       WidgetFrame (skeleton → error → widget, locale + theme) and mountWidget
src/samples/     made-up tool results and a recording fake bridge (tests and previews only)
src/widgets/     restaurant-list, menu, cart, checkout-card, order-tracker (main.tsx = bundle entry)
scripts/         build-widgets.mjs (one Vite build per widget) + inline-html.mjs (JS/CSS → one HTML)
```

```bash
pnpm --filter @maple/app-widgets build      # → apps/mcp/static/widgets/<name>.v1.html
pnpm --filter @maple/app-widgets typecheck
pnpm --filter @maple/app-widgets test       # logic, render and axe tests (jsdom)
```

`src/samples/savedPay.ts` has one ready-made card per payment state. The one-time code in it never leaves `src/pay`.

Rules: no network from a widget (tools only through the host), every string from `agent.*` in `@maple/i18n`, money only via
`formatCents`, totals only from `quote_order`, tool text rendered as text. Bump `VERSION` in `scripts/build-widgets.mjs`
(and the URIs in apps/mcp) on breaking changes. Opened outside a host (file://) a widget stays on its skeleton.
