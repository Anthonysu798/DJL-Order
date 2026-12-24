---
name: DJL Order
description: A restaurant's day in light. The sky behind the page follows the clock, the work sits on white cards, and one ember panel holds what matters most.
colors:
  bg: "#EFF0F3"
  rail: "#FFFFFF"
  surface: "#FFFFFF"
  sunken: "#F3F4F6"
  raised: "#FFFFFF"
  paper: "#FFF4E8"
  ink: "#15161B"
  ink-muted: "#42454F"
  ink-subtle: "#595D68"
  line: "#E2E4E9"
  line-strong: "#C3C7CF"
  field: "#858A95"
  accent: "#B83805"
  accent-hover: "#962C02"
  accent-wash: "#F0F1F4"
  on-accent: "#FFFFFF"
  attention: "#E39A12"
  success: "#0C6E40"
  success-wash: "#DFF5E8"
  warning: "#7A4A00"
  warning-wash: "#FFEFCC"
  danger: "#B5122F"
  danger-wash: "#FFE6EA"
  series-1: "#E8500F"
  series-2: "#1668C9"
  series-3: "#E0A21A"
  grid: "#ECEEF1"
typography:
  display: { fontFamily: "Radio Canada Variable, PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, sans-serif", fontSize: "60px", fontWeight: 500, lineHeight: 1.03, letterSpacing: "-0.025em" }
  figure: { fontFamily: "Radio Canada Variable, sans-serif", fontSize: "84px", fontWeight: 500, lineHeight: 0.95, letterSpacing: "-0.03em" }
  title: { fontFamily: "Radio Canada Variable, PingFang SC, Noto Sans SC, sans-serif", fontSize: "18px", fontWeight: 500, lineHeight: "24px" }
  body: { fontFamily: "Radio Canada Variable, PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, system-ui, sans-serif", fontSize: "15px", fontWeight: 400, lineHeight: 1.5 }
  label: { fontFamily: "Radio Canada Variable, PingFang SC, Noto Sans SC, system-ui, sans-serif", fontSize: "14px", fontWeight: 500, lineHeight: 1.45 }
  caption: { fontFamily: "Radio Canada Variable, PingFang SC, Noto Sans SC, system-ui, sans-serif", fontSize: "12px", fontWeight: 400, lineHeight: 1.25 }
rounded:
  sm: "12px"
  md: "16px"
  lg: "26px"
  full: "9999px"
spacing:
  card-gap: "16px"
  card-phone: "20px"
  card: "24px"
  gutter-phone: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
components:
  button-primary: { backgroundColor: "#C2410C", textColor: "#FFFFFF", rounded: "{rounded.full}", padding: "0 20px", height: "44px", typography: "{typography.body}" }
  button-secondary: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.full}", padding: "0 20px", height: "44px" }
  button-danger: { backgroundColor: "#C0123A", textColor: "#FFFFFF", rounded: "{rounded.full}", padding: "0 20px", height: "44px" }
  input: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.sm}", padding: "0 14px", height: "44px" }
  card: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.lg}", padding: "24px" }
---

# Design system: DJL Order

Covers the customer site, the restaurant dashboard, the staff console and the chat widgets.
Code: tokens in `packages/ui/src/styles/tokens.css`, surfaces, motion and messages beside it, primitives in `packages/ui/src/primitives`, messages in `packages/ui/src/feedback`, shell in `packages/ui/src/shell`, charts in `packages/ui/src/charts`. Why it looks this way: the 2026-12-23 Design rows in `specs/DECISIONS-LOG.md`. Screens: `docs/screens/`, made by `pnpm test:e2e` (not in git).

## Overview

**The idea: "Service light".** A restaurant's day has its own light: pale before opening, bright at lunch, orange at dinner, blue after close. That light is the background of the app. The work sits in front of it on plain cards.

- **Product.** Order from local Canadian restaurants at the restaurant's own prices plus $1, on this site or by asking ChatGPT or Claude. Restaurants run those orders on a tablet.
- **Character.** Warm, quick, exact.
- **Moments.** The ember panel: today's sales on Today, what is left for the restaurant on Finance, the restaurant's name on its menu.
- **Signature.** Diagonal hatching for whatever has not happened yet: steps ahead, hours closed, room left in a bar, an empty lane.

**The one rule: one ember panel per screen.** It holds the one thing that matters most there. A second panel that needs weight is `night`. Everything else is a white card. If two things on a page glow, one of them is wrong.

## Colors

- **Sky** (`m-sky`): three soft lights, fixed behind the page. The dashboard takes them from the restaurant's own clock (`daypart.ts`: morning, midday, evening, night). Customer pages keep midday.
- **Ember** (`--g-ember`): the main panel and progress already made. Text on it is always dark.
- **Main button** (`--m-button`): one solid burnt orange with white text, a lit upper edge, a darker lower one and a short shadow. No gradient, no glow.
- **Ink**: a filled ink pill marks the page you are on and the choice you made. This keeps ember free for the thing to do next.
- **Red** (`--g-red`) is a mistake or something that cannot be undone. **Green** (`--g-green`) is a success. Both carry white text and are never decoration.
- **Text**: ink, ink-muted, ink-subtle. All reach 4.5:1 on every surface.
- **Charts** in fixed order: ember, blue, amber. Told apart by colour-blind readers, and always with names beside them.

Dark theme keeps the roles on near-black. It follows the system unless the person chose otherwise. Paper always prints light.

`packages/testing/test/designTokens.test.ts` checks every text colour on every surface, text on each stop of each gradient, and that the chat widgets use the same values.

**Colour never speaks alone.** Every dot, bar and tint has its words beside it.

## Typography

One family, Radio Canada, open source (OFL) and drawn for Canada's public broadcaster, with full French accents. Its width axis does the work of a second face: 100% for text, 84% for titles (`font-display`), 75% for big numbers (`m-figure`). Chinese uses the system's own faces.

- **Page title** 60px, 40px on phones. **Big figure** 44 to 84px. **Card title** 18px. **Body** 15px. **Label and hint** 14px. **Caption** 12px, the smallest size.
- Weights 400 and 500. The wordmark and order codes use 600.
- Sentence case. No uppercase tracked labels, no kickers above titles, no italics, no gradient text.
- Columns of numbers use tabular figures (`m-tnum`). Chinese gets strict line breaking, no letter-spacing and no synthesised styles.

## Layout

Breakpoints 600, 1024 and 1280px. Everything sits on a 4px grid. Cards are 16px apart, 24px inside, 20px on phones.

- **Dashboard pages** are a grid of cards of different sizes, never a row of equal ones. What waits for an answer comes before figures.
- **Customer pages** are one column under a floating glass bar. Menus run two columns of dishes. Paying and following an order have their own look, below.
- **Consoles** have a sidebar from 1280px, an icon rail from 600px and a floating bar on phones.

## Payment pages

Checkout (`/c/…`), the order page and its receipt (`/o/…`), help with an order (`/help/orders/…`) and saved cards (`/account/payment-methods`) don't use Service light. A person about to pay looks for the price and for anything odd, so these pages are one flat sheet.

- **Character.** Exact, unhurried, neighbourly. **World.** The counter of a takeaway: the bill and the card machine.
- **Moment.** The bill. Its total is the largest number on the page. **Signature.** The bottom line of a guest check: one rule above the total, two below (`m-bottom-line`). Only checkout, the order page and the receipt use it.
- **Surface.** `m-plain` on the page: white, or near-black in the dark theme. Thin rules and space part the sections. No cards, sky, glass, glow, gradient, torn paper, ember panel or entrance motion.
- **Corners.** 8px on fields and buttons (`shape="key"`), 14px on dialogs. No pills. `m-plain` changes the radius variables, so shared controls follow.
- **Type.** Title 28px, 30 to 32 from 600px. Section title 17px. Body 15px. Notes 14px. Total 28px.
- **Header.** A plain bar with one line under it. Checkout has no links out, only the name, a lock with "Secure checkout" and the language.
- **Checkout** from 1024px: details at the left, the bill at the right behind an upright rule, in view while the details scroll. On a phone the bill comes first and the total is repeated above the Pay button.
- **Order page**: the restaurant and order code, what is happening, then the one thing to read across a counter at 44px: the ready time, or the code once it's ready. Under it the steps as a plain list: ink dots behind, one orange dot now, hollow dots ahead, red where it stopped. The bill at the right. No pop-up repeats what the page says.
- **Saved cards**: rows between thin rules. The network's mark, brand and last four digits, expiry, a switch for chat payment, a quiet Remove. "Add a card" is the last row, an empty card slot.
- **Card marks** (`CardMark`): the networks' own marks on a white card face in both themes. They name a card the person saved and are never decoration. A network without a mark gets the plain card icon.
- **Controls** (Radix, in the shadcn/ui pattern): `Section`, `SwitchRow`, `CheckRow`, `RadioRows`, `ChoiceSegments`, `ConfirmDialog`, `Notice`. A switch acts at once. A checkbox waits for the form's button.
- **Stripe's form** is drawn to match (`elementsAppearance`), with 16px text so phones don't zoom in.

## Shapes and depth

12px on fields, 16px on messages and photos, 26px on cards and sheets. Buttons, chips and search fields are pills. Cards have a hairline, a lit upper edge and one soft shadow. Glass (`m-glass`) is only for bars that float over moving content, and turns solid when the person asked for less transparency.

## Components

- **Panel**: a card. `tone="ember"` for the one main panel, `tone="night"` for a second heavy one, `paper` for an order or its price.
- **Amount row** (`AmountRow`, `m-leader`): name, dots, amount. The amount arrives formatted from the server.
- **Messages** (`toast()`, `Toaster`): a green, red or neutral card. They lie on top of each other, newest in front, and fan out when pointed at or reached with Tab. A red one stays until it is closed. A line shows the time left on the others.
- **Dialogs** (`Sheet`): `tone="danger"` and `tone="success"` give a gradient head with a drawn sign. When one opens over another, the one behind steps back.
- **Field errors**: a red gradient ring, one short shake, and the words below in a tinted line (`m-fault`), tied with `aria-describedby`.
- **Order ticket**: light runs round its edge until somebody answers it.
- **Progress** (`RouteStrip`): filled bars behind, hatched ahead, red where an order ended early.
- **Figures** (`RollingNumber`, `StatTile`): digits roll to the new value. Screen readers get the number once.
- **Buttons**: 36 (44 on touch) / 44 / 56px. `shape="key"` has the corners of a field and goes down when pressed, for forms where the two stand together.
- **Lists** are real `<select>` elements with a styled list (`styles/select.css`). A browser that cannot style the list shows its own.
- **Sign-in** is one light page for everyone (`m-day`), whatever the theme of the dashboard, beside a photo of a real kitchen (`docs/PHOTOS.md`).
- **Icons**: Hugeicons free, stroke-rounded, through `Icon` (18px, stroke 1.6). Add glyphs to `icons.ts` under the name of their job.

## Motion

Everything is CSS and moves only `transform` and `opacity`, apart from small colour changes.

- **Press**: the button gives to 96% and light spreads from its middle.
- **Hover**: a card that opens something rises 3px; light follows the pointer across it.
- **Scroll**: cards settle into place as they come in. Their text is never dimmed.
- **Page change**: the old page leaves in 130ms, the new one rises in 320ms.
- **Charts and figures** grow from their baseline once.
- Two things loop: the light round an order that waits, and the shimmer of a loading block. Reduced motion stops all of it and shows the result.

## Words

Plain words, short sentences, no exclamation marks, no dashes as pauses, no full stop after a label. Say what happens next. Every string is in `packages/i18n` in four languages; check each layout in French (longest) and Chinese.

## Always

- 44px targets, a visible focus outline (2px, 2px away; text fields: 1px on their own border, no glow), 4.5:1 text, keyboard use of everything.
- Sample figures say "Sample".
- No emoji, sparkles, gradient text, decorative illustration or rows of identical cards.
