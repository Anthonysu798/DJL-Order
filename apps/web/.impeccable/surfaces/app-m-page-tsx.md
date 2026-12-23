---
version: 1
slug: "app-m-page-tsx"
primary_target: "app/m/page.tsx"
related_targets: ["app/m/layout.tsx"]
---

# Merchant dashboard (apps/web /m, onboarding, sign-in)

Mode: operate. Audience: counter staff on a landscape tablet during service (first), owners on a laptop (second). Task: never miss an order; keep store, menu and hours true. Constraints: shadcn/ui-style components on Radix, Motion for state transitions only (no glow, beams, sparkles), Hugeicons stroke-rounded, en-CA + zh-Hans, WCAG 2.2 AA.

## Direction contract
THESIS: Orders ride a line. The order lifecycle is drawn as a TTC-style route strip (New, Accepted, Preparing, Ready, Picked up/Delivered); the dashboard refuses the category default of grey cards with a sparkline in every stat tile.
OWN-WORLD: Tile-grey #EDECE7 rail, #F6F5F1 tile ground, white enamel work surfaces, signage black #141414 type and primary buttons. Hue is quarantined: Line 1 yellow #F8C300 (pickup, waiting), Line 2 green #00853F (delivery, open/ready), TTC red #DA291C (missed, stopped) appear only in line bullets, route strips, the 4px band above the top bar and the one chart's "now" marker. Round line bullets carry counts. Jost for titles, codes and figures; Figtree for UI text.
STORY: Staff see waiting orders first with the time left and one black Accept; owners read store facts, a service-status list and one chart. Sample figures are labelled.
FIRST VIEWPORT: 240px rail; 4px yellow band; 60px white top bar (store switcher, status bullet, Busy, Pause, search ⌘K); title "Today" with the date; facts strip; two order cards with route strips and 44px Accept; right column "Service now" bullets and orders-per-hour chart with channel mix; four compact stats below.
FORM: grounded direction 6 of 7 (TTC subway signage), seed:44b337d434454152. Raises: colour quarantine; nothing disappears, it cancels; whole-cell menu tiles with struck sold-out; one fixed dot-size ramp in the hourly chart.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
