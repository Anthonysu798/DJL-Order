---
name: DJL Order
description: Restaurant ordering set like a printed takeout menu; the only surface on the page is the order itself.
colors:
  bg: "#FFFFFF"
  rail: "#F6F7F5"
  surface: "#FFFFFF"
  sunken: "#F4F5F3"
  paper: "#EAF2E8"
  ink: "#171A17"
  ink-muted: "#474C47"
  ink-subtle: "#5F655F"
  line: "#E5E7E4"
  line-strong: "#C3C8C2"
  field: "#8C938B"
  accent: "#1B5A38"
  accent-hover: "#13442A"
  accent-wash: "#EDF0EC"
  on-accent: "#FFFFFF"
  attention: "#D99A00"
  success: "#1B6B41"
  success-wash: "#EAF2E8"
  warning: "#7A5200"
  warning-wash: "#FAF1DA"
  danger: "#AB2E1C"
  danger-wash: "#FAECE8"
  series-2: "#8B918A"
  series-3: "#CBD0CA"
  grid: "#ECEEEB"
typography:
  display: { fontFamily: "Radio Canada Big Variable, Radio Canada Variable, PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, sans-serif", fontSize: "36px", fontWeight: 500, lineHeight: 1.05, letterSpacing: "-0.02em" }
  headline: { fontFamily: "Radio Canada Big Variable, PingFang SC, Noto Sans SC, sans-serif", fontSize: "22px", fontWeight: 500, lineHeight: 1.25 }
  title: { fontFamily: "Radio Canada Big Variable, PingFang SC, Noto Sans SC, sans-serif", fontSize: "18px", fontWeight: 500, lineHeight: "24px" }
  total: { fontFamily: "Radio Canada Big Variable, sans-serif", fontSize: "28px", fontWeight: 500, lineHeight: 1 }
  body: { fontFamily: "Radio Canada Variable, PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, system-ui, sans-serif", fontSize: "15px", fontWeight: 400, lineHeight: 1.5 }
  label: { fontFamily: "Radio Canada Variable, PingFang SC, Noto Sans SC, system-ui, sans-serif", fontSize: "14px", fontWeight: 500, lineHeight: 1.45 }
  caption: { fontFamily: "Radio Canada Variable, PingFang SC, Noto Sans SC, system-ui, sans-serif", fontSize: "12px", fontWeight: 400, lineHeight: 1.25 }
rounded:
  sm: "8px"
  md: "10px"
  lg: "14px"
  full: "9999px"
spacing:
  cluster: "12px"
  row: "16px"
  section: "40px"
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
components:
  button-primary: { backgroundColor: "{colors.accent}", textColor: "{colors.on-accent}", rounded: "{rounded.sm}", padding: "0 16px", height: "44px", typography: "{typography.body}" }
  button-primary-hover: { backgroundColor: "{colors.accent-hover}" }
  button-secondary: { textColor: "{colors.ink}", rounded: "{rounded.sm}", padding: "0 16px", height: "44px" }
  button-ghost: { textColor: "{colors.ink-muted}", rounded: "{rounded.sm}", padding: "0 16px", height: "44px" }
  button-ghost-hover: { backgroundColor: "{colors.accent-wash}", textColor: "{colors.ink}" }
  button-danger: { textColor: "{colors.danger}", rounded: "{rounded.sm}", padding: "0 16px", height: "44px" }
  input: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.sm}", padding: "0 12px", height: "44px" }
  order-paper: { backgroundColor: "{colors.paper}", textColor: "{colors.ink}", padding: "20px 20px 32px" }
---

# Design system: DJL Order

Covers the customer site, the restaurant dashboard, the staff console and the chat widgets.
Code: tokens in `packages/ui/src/styles.css`, primitives in `packages/ui/src/primitives`, shell in `packages/ui/src/shell`, charts in `packages/ui/src/charts`, icons in `packages/ui/src/icons`. Why it looks this way: the 2026-12-22 Design row in `specs/DECISIONS-LOG.md`. Screens: `docs/screens/`, made by `pnpm test:e2e` (not in git).

## Overview

**The idea: "Guest check".** DJL Order looks like the things a neighbourhood restaurant already prints: a takeout menu, and the pale green pad an order is written on.

- **Product.** Order from local Canadian restaurants at the restaurant's own prices plus $1, on this site or by asking ChatGPT or Claude. Restaurants run those orders on a tablet.
- **Character.** Plain-spoken, exact, neighbourly.
- **Moments.** On the landing page a sentence becomes a real order check. On the board an order is a ticket with its countdown.
- **Signature.** Dots that lead from a name to its amount, as on a printed menu.

**The one rule: only an order or its price gets a surface.** Everything else sits straight on the page and is separated by space and a hairline. If something other than an order needs a box, the layout is wrong.

## Colors

One neutral ramp with a trace of green, one accent, one attention colour.

- **Spruce** (`accent`): the primary button, the selected choice, progress already made, the wordmark. One filled button per view.
- **Paper** (`paper`): the order pad. Tickets, the check on the landing page, cart and checkout totals, the pickup code, receipts. Nothing else.
- **Ink, ink-muted, ink-subtle**: what you read, what supports it, hints. All reach 4.5:1 on `bg`, `rail`, `sunken` and `paper`.
- **Hairlines** (`line`, `line-strong`): separation. `field` outlines inputs and reaches 3:1, because the outline is what shows where to type.
- **Attention** (`attention`): an amber dot next to words, for something that waits. Never text.
- **Danger, warning, success** and their washes: messages and figures that mean exactly that.
- **Charts**: the series that matters is `accent`; the others step down the grey ramp.

Dark theme keeps the roles: ground `#131513`, paper `#1B2A20`, ink `#EDF0EC`, accent `#8DCFA6` with dark text on it. It follows the system unless the person chose otherwise.

**Colour never speaks alone.** Every dot, bar and tint has its words beside it.

## Typography

Radio Canada for text and Radio Canada Big for names, codes and totals. Both are open source (OFL) and were drawn for Canada's public broadcaster, with full French accents. Chinese uses the system's own faces.

- **Page title** 36px, 30px on phones; the landing headline is larger. **Section title** 18px. **Sheet title** 22px. **Total** 28px. **Body** 15px. **Label and hint** 14px. **Caption** 12px, the smallest size.
- Two weights: 400 and 500. The wordmark and order codes use 600.
- Sentence case. No uppercase tracked labels, no kickers above titles, no italics.
- Columns of numbers use tabular figures (`m-tnum`). The display face keeps proportional figures, because its tabular full stop is as wide as a digit.
- Chinese gets strict line breaking, no letter-spacing and no synthesised styles.

## Layout

Breakpoints 600, 1024 and 1280px. Everything sits on a 4px grid. Gutters 16 / 24 / 32px.

- **Customer pages** are one reading column. Menus run two columns of dishes from 1024px with the categories beside them. Checkout and tracking stay one narrow column at every size.
- **Consoles** have a 240px rail from 1280px, a 72px icon rail from 600px and a bottom bar on phones. Pages open on the work: orders that wait come before figures.
- **Text lines up.** A button without a fill at the edge of a column uses `flush`, so its words align with the text above it.
- Space inside a group is smaller than space between groups. Sections start with a hairline and 16px.

## Elevation

None. Sheets, menus and dialogs float with `shadow-pop`; nothing else has a shadow. Paper is told apart by its colour and its torn edge.

## Shapes

8px on controls, 10px on photos and messages, 14px on sheets. Dots, counts and progress bars are round. Paper has square corners and a torn bottom edge (`m-torn`).

## Components

- **Amount row** (`AmountRow`, `m-leader`): name, dots, amount. The signature. Use it wherever a name has an amount: order lines, taxes, totals, statements. The amount arrives formatted from the server.
- **Panel**: hairline, title, content. `paper` turns it into the order pad and is only for an order or its price.
- **Order ticket**: code and countdown, what to make, how it's collected, one 44px Accept. It flushes twice when it arrives, then stays still.
- **Progress** (`RouteStrip`): one short bar per step with its words below. An order that ended early shows where it stopped, in `danger`.
- **Status** (`StatusChip`): an 8px dot and words. No pill.
- **Buttons**: 36 (44 on touch) / 44 / 56px. Primary filled, secondary outlined, ghost plain, danger outlined with red text. Press scales to 0.98.
- **Fields**: visible label above, 44px, errors below in words and tied with `aria-describedby`.
- **Figures** (`StatTile`): label, number, change against a named period. No icon, no sparkline, no box.
- **Charts**: one main chart per page, with a tooltip and a table view.
- **Banner**: info, warning, danger, offline. Announced politely.
- **Icons**: Hugeicons free, stroke-rounded, through `Icon` (18px, stroke 1.6). Add glyphs to `icons.ts` under the name of their job. An icon that only repeats the word next to it is left out.

## Motion

One curve, `cubic-bezier(0.22, 1, 0.36, 1)`, 100 to 300ms. Only the thing that changed moves. Nothing loops except the spinner in a busy button. Reduced motion goes straight to the result.

## Words

Plain words, short sentences, no exclamation marks, no dashes as pauses, no full stop after a label. Say what happens next. Every string is in `packages/i18n` in four languages; check each layout in French (longest) and Chinese.

## Always

- 44px targets, a visible focus outline (2px, 2px away), 4.5:1 text, keyboard use of everything.
- Sample figures say "Sample".
- No gradients, glows, glass, sparkles, emoji, decorative illustration or rows of identical cards.
