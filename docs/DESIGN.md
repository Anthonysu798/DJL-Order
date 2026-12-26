---
name: DJL Order
description: One light theme in black, white and grey, four looks. Customers get a food-ordering app: a side rail, a white top bar, food pictures. Restaurants get "Service light", a dashboard of white cards on flat grey with one yellow panel.
colors:
  bg: "#F3F3F3"
  rail: "#FFFFFF"
  surface: "#FFFFFF"
  sunken: "#F3F3F3"
  fill: "#EEEEEE"
  fill-hover: "#E2E2E2"
  raised: "#FFFFFF"
  paper: "#FFF4E8"
  ink: "#000000"
  ink-muted: "#4B4B4B"
  ink-subtle: "#5E5E5E"
  line: "#E8E8E8"
  line-strong: "#C4C4C4"
  field: "#868686"
  accent: "#000000"
  accent-hover: "#333333"
  accent-wash: "#F3F3F3"
  on-accent: "#FFFFFF"
  attention: "#E39A12"
  success: "#0B7A3E"
  success-wash: "#E6F4EC"
  warning: "#7A4A00"
  warning-wash: "#FFEFCC"
  danger: "#B5122F"
  danger-wash: "#FFE6EA"
  series-1: "#E8500F"
  series-2: "#1668C9"
  series-3: "#E0A21A"
  grid: "#EEEEEE"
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
  button-primary: { backgroundColor: "#000000", textColor: "#FFFFFF", rounded: "{rounded.full}", padding: "0 20px", height: "44px", typography: "{typography.body}" }
  button-secondary: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.full}", padding: "0 20px", height: "44px" }
  button-danger: { backgroundColor: "#C0123A", textColor: "#FFFFFF", rounded: "{rounded.full}", padding: "0 20px", height: "44px" }
  input: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.sm}", padding: "0 14px", height: "44px" }
  card: { backgroundColor: "{colors.surface}", textColor: "{colors.ink}", rounded: "{rounded.lg}", padding: "24px" }
---

# Design system: DJL Order

Covers the customer site, the restaurant dashboard, the staff console and the chat widgets. There is one light theme and no dark one, whatever the device says. There are four looks:

| Look | Where | Class |
|---|---|---|
| **Customer site**: a food-ordering app in black and white | every page a customer opens: `/`, `/search`, `/s/…`, `/cart`, `/account…`, `/chat`, `/g/…`, `/help…`, `/legal/…`, `/waitlist…`, `/c/…`, `/o/…`, the 404 and error pages | `m-plain cx` |
| **Plain sheet**: white, flat, no gradient | the driver's page (`/d`) | `m-plain` |
| **Service light**: flat grey ground, cards, one ember panel | the restaurant dashboard (`/m`). Onboarding has its own section below | `m-ground` |
| **Staff console**: white panels on a pale page, thin rules, no gradient | the staff console (`/admin`) | `m-console` |

Tokens, type, icons, words and the rules under "Always" are shared. The sections "Overview", "Shapes and depth", "Components" and "Motion" describe Service light unless they say otherwise.

Code: tokens in `packages/ui/src/styles/tokens.css`, surfaces, motion and messages beside it, primitives in `packages/ui/src/primitives`, messages in `packages/ui/src/feedback`, shell in `packages/ui/src/shell`, charts in `packages/ui/src/charts`. Why it looks this way: the 2026-12-23 Design rows in `specs/DECISIONS-LOG.md`. Screens: `docs/screens/`, made by `pnpm test:e2e` (not in git).

## Overview

**The idea: "Service light".** The work sits on plain white cards over one flat grey ground. One yellow panel carries what matters most. The background has no fixed gradient: the owner had the sky that followed the clock removed on 2026-12-24, and asked the same day for a light that follows the pointer instead.

- **Product.** Order from local Canadian restaurants at the restaurant's own prices plus $1, on this site or by asking ChatGPT or Claude. Restaurants run those orders on a tablet.
- **Character.** Warm, quick, exact.
- **Moments.** The ember panel: the day's numbers over the hourly chart on Today, what is left for the restaurant on Finance.
- **Signature.** Diagonal hatching for whatever has not happened yet: steps ahead, hours closed, room left in a bar, an empty lane.

**The one rule: one ember panel per screen.** It holds the one thing that matters most there. A second panel that needs weight is `night`. Everything else is a white card. If two things on a page glow, one of them is wrong.

## Colors

- **Ground** (`m-ground`): flat `--m-bg` grey behind the page. No sky, no fixed gradient, the same at every hour.
- **Pointer light** (`GroundLight`, `m-light`): on a screen with a mouse, a pale light follows the pointer behind the cards in three layers that move at different speeds: a wide white glow that lags, a yellow glow under the pointer, and a dot grid seen only inside the light. Every dashboard card also lights faintly under the pointer (`m-glow`). Nothing shows before the pointer moves, on touch screens, in print, or when the person asked for less motion. It never carries meaning.
- **Ember** (`--g-ember`): the main panel, flat yellow `#ffd02e`, the yellow of the restaurants page and of setup. Text on it is always dark. Progress already made (`m-heat-x`) is ink on a light card and yellow on a night panel.
- **Main button** (`--m-button`): solid black with white text, flat. Never orange. The customer site draws its own (`.btn` in the kit).
- **Ink**: a filled ink pill marks the page you are on and the choice you made. Counts are ink too, white on a black part.
- **Red** (`--g-red`) is a mistake or something that cannot be undone. **Green** (`--m-success`, `--g-green`) is a success, a place that is open, or where an order is now. Both carry white text and are never decoration.
- **Text**: ink, ink-muted, ink-subtle. All reach 4.5:1 on every surface.
- **Charts** in fixed order: ember, blue, amber. Dashboard only. Told apart by colour-blind readers, and always with names beside them.

Dark values exist only inside a `night` panel: a neutral message, a chart's label.

`packages/testing/test/designTokens.test.ts` checks every text colour on every surface, text on the ember panel and on each stop of the red, green and night gradients, and that the chat widgets use the same values.

**Colour never speaks alone.** Every dot, bar and tint has its words beside it.

## Typography

One family, Radio Canada, open source (OFL) and drawn for Canada's public broadcaster, with full French accents. Its width axis does the work of a second face: 100% for text, 84% for titles (`font-display`), 75% for big numbers (`m-figure`). Chinese uses the system's own faces.

- **Page title** 60px, 40px on phones (customer site: 28 to 30px, below). **Big figure** 44 to 84px. **Card title** 18px. **Body** 15px. **Label and hint** 14px. **Caption** 12px, the smallest size.
- Weights 400 and 500; headings of the customer site 700. The wordmark and order codes use 600.
- Sentence case. No uppercase tracked labels, no kickers above titles, no italics, no gradient text.
- Columns of numbers use tabular figures (`m-tnum`). Chinese gets strict line breaking, no letter-spacing and no synthesised styles.

## Layout

Breakpoints 600, 1024 and 1280px. Everything sits on a 4px grid. Cards are 16px apart, 24px inside, 20px on phones.

- **Dashboard pages** are a grid of cards of different sizes, never a row of equal ones. What waits for an answer comes before figures.
- **Customer pages** have their own look, next.
- **Consoles** have a flush white sidebar: from 900px every page is named beside its icon, in groups (Daily, Manage), with search on top and a fold button; from 600px, or folded, it is an 84px rail with each name under its icon, never an icon alone. Phones get a tab bar along the bottom edge. The header is a flush white bar with a hairline under it, and the page title is 34px (30px on a phone). The mark is a yellow letter on a black tile (`BrandMark`).

## Customer site

Somebody hungry compares places and prices, then pays. The site works like a food-ordering app: the food, the time and the price are the loudest things on it, and the frame around them stays quiet. The approved design is the artifact `602840ea` (DECISIONS-LOG 2026-12-24); its phone boards are for the later app, not this site.

- **Where it lives.** `features/shop-kit` holds the controls (`kit.css` lists every class at the top), `features/shop-shell` the frame. Everything sits under one root class, `.cx`, so nothing reaches the dashboard or the console. A screen's own styles go in its `styles/` folder, inside `@layer components { .cx { … } }`.
- **Frame** (`CustomerShell`). A side rail (order, account, more, language, what an order costs, sign in) and a white top bar (Pickup or Delivery, area, search, cart). Below 1100px the rail goes away; below 760px tabs sit at the foot of the screen. Sign-in, the gate and "not found" stand alone (`data-bare`); help for one order fills the window (`data-fill`).
- **Width.** Container queries on the root, never `@media`: `@container app (max-width:760px)` is a phone, `1100px` is where the rail goes.
- **Surface.** White, with grey plates and cards that have a hairline and one soft shadow. No glass, no coloured gradients, no glow. The black button carries the only gradient, from ink to ink.
- **Colour.** Black, white and grey. Green is open, live or done; red is a mistake or an ending. All other colour comes from the food.
- **Corners.** Buttons, chips, search and the area are pills. Fields and restaurant cards 12px, panels 16px, photos inside a card follow its corner.
- **Pictures.** The restaurant's own photo when there is one (`ShopPhoto`); otherwise a drawn picture of its kind of food (`public/shop/categories`), and for a kind without a drawing its initial. A drawing never stands in for a dish on a menu.
- **Moments.** The drawn foods in the category strip, the photo wall beside sign-in, the drawn object on the order page. **Signature.** The guest check: one rule above a total, two below. Only under a total.
- **Type.** Headings 700, everything else 400 or 500. Page title 32px (28 on a phone), a restaurant's name 30 to 44px by width, a total 28px, the ready time larger still.
- **Motion.** Things rise once when they arrive, buttons give under the finger (0.96), a count bumps when it changes, a dish sheet slides in. Two things move by themselves, the photo wall and the example questions: both have a pause button. Reduced motion stops all of it.
- **Truth.** A page shows only what the API returns: no ratings, no "popular near you", no invented counts. Money is the server's text or its cents, never added up in the browser.

### Paying and following an order

- **Checkout** (`/c/…`) has no rail. How you want it, your details, tip, who you buy from, payment at the left; the bill at the right, in view while the details scroll, with the Pay button on it. On a phone the bill follows the steps and Pay stays at the foot of the screen.
- **Order page** (`/o/…`): what is happening, the ready time or the code to show at the counter, and four steps. There is no map: the API gives no positions.
- **Cart.** Beside the menu on a wide screen (`CartPanel`), a bar at the foot on a narrow one, and a page of its own at `/cart`.
- **Saved cards** pay in a chat only, and the page says so. Card marks (`CardMark`) are the networks' own, on a white card face.
- **Stripe's form** is drawn to match (`elementsAppearance`), with 16px text so phones don't zoom in.

## Shapes and depth (Service light)

12px on fields, 16px on messages and photos, 26px on sheets and on cards outside the dashboard; inside the dashboard (`m-ground`) cards are 20px and their shadow is lighter. Buttons, chips and search fields are pills. Cards have a hairline, a lit upper edge and one soft shadow. Glass (`m-glass`) is only for bars that float over moving content, and turns solid when the person asked for less transparency.

## Components (Service light)

- **Panel**: a card. `tone="ember"` for the one main panel, `tone="night"` for a second heavy one, `paper` for an order or its price.
- **Amount row** (`AmountRow`, `m-leader`): name, dots, amount. The amount arrives formatted from the server.
- **Messages** (`toast()`, `Toaster`): a green, red or neutral card. They lie on top of each other, newest in front, and fan out when pointed at or reached with Tab. A red one stays until it is closed. A line shows the time left on the others.
- **Dialogs** (`Sheet`): `tone="danger"` and `tone="success"` give a gradient head with a drawn sign. When one opens over another, the one behind steps back.
- **Field errors**: a red gradient ring, one short shake, and the words below in a tinted line (`m-fault`), tied with `aria-describedby`.
- **Order ticket**: light runs round its edge until somebody answers it.
- **Progress** (`RouteStrip`): filled bars behind, hatched ahead, red where an order ended early.
- **Figures** (`RollingNumber`, `StatTile`): digits roll to the new value. Screen readers get the number once.
- **Buttons**: 36 (44 on touch) / 44 / 56px. `shape="key"` has the corners of a field and goes down when pressed: on driver pages, and in forms where the two stand together.
- **Lists** are real `<select>` elements with a styled list (`styles/select.css`). A browser that cannot style the list shows its own.
- **Sign-in** is one light page for everyone (`m-day`), whatever the theme of the dashboard, beside a photo of a real kitchen (`docs/PHOTOS.md`).
- **Icons**: Hugeicons free, stroke-rounded, through `Icon` (18px, stroke 1.6). Add glyphs to `icons.ts` under the name of their job.

## Motion (Service light)

Everything is CSS and moves only `transform` and `opacity`, apart from small colour changes.

- **Press**: the button gives to 96% and light spreads from its middle.
- **Hover**: a card that opens something rises 3px; light follows the pointer across it.
- **Scroll**: cards settle into place as they come in. Their text is never dimmed.
- **Page change**: the old page leaves in 130ms, the new one rises in 320ms.
- **Charts and figures** grow from their baseline once.
- Two things loop: the light round an order that waits, and the shimmer of a loading block. Reduced motion stops all of it and shows the result.

## Words

Plain words, short sentences, no exclamation marks, no dashes as pauses, no full stop after a label. Say what happens next. Every string is in `packages/i18n` in four languages; check each layout in French (longest) and Chinese.

## Staff console
`/admin` is where a small operations team runs the network. It has its own flat look; the sky, glass, pointer light, ember panel and every gradient stay out of it. Code: `apps/web/src/features/admin-shell`, `packages/ui/src/styles/console.css`.
- **Character.** Exact, calm, on duty.
- **World.** The pass of a kitchen: order tickets, a spike, a bell. Black ink on white.
- **Moments.** The numbers of the network right now (Overview, Live): one strip of figures, one bar of orders by stage in steps of ink.
- **Signature.** A green dot for what is live, and order codes and build numbers in the fixed-width face (`m-code`).
- **Frame.** A fixed side list 256px wide, in named groups; a 56px bar on top with where you are, search (`⌘K`), the bell and the account; the page under it, at most 1440px. Under 1024px the list is a drawer. Sign out is at the foot of the list, in the account menu and on the second sign-in step.
- **Surfaces.** Page `#f7f7f7`, panels white with a 1px rule and 12px corners, no shadow. Controls 8–10px. Dialogs, menus and messages get the same values through `body:has(.m-console)`, because they are drawn outside the frame.
- **Colour.** Black, white and grey. Red only for what is wrong or late, green only for what is live or went well, each as one flat colour.
- **Pages.** A heading and one line under it; then, where there is something to count, one `FigureStrip` (two to four numbers, never a chart); then panels. Rows of the side list and of lists are 36px, 44px on touch.
- **Pictures.** Three drawn objects, grey on white, for empty pages and the second sign-in step only (`apps/web/public/console`): a ticket on a spike with a bell, a noodle bowl with a drink, a maple leaf. Never beside real numbers as decoration.
- **Messages.** A change that went through says so in a green message at the bottom right; one that did not says why in plain words where the person pressed.

## Restaurants page
`/restaurants` is a sales page with a look of its own; nothing here applies to the site or the dashboard. Code: `apps/web/src/features/landing`.
- **Colour:** black `#0c0b0a`, white, one yellow `#ffd02e`, neutral greys (`styles/theme.css`). No green, no beige. Light only.
- **Type:** Geist, and Geist Mono for order codes. Titles sit tight (-0.045em); Han text never does.
- **Size:** everything follows the page's own width (`cqi`), so it holds at 390, 820, 1440 and beyond.
- **Motion:** `motion/scenes.ts` finds elements by `data-m`. Titles rise line by line, the screens tip up, the dishes hold while the page scrolls. It never hides what it does not bring back, and reduced motion shows everything in place.
- **Samples** (orders, dishes, today's sales) say that they are made up.

## Restaurant setup
`/onboarding` shares the restaurants page's colours, so a restaurant that signs up there lands somewhere that looks the same. Code: `apps/web/src/features/onboarding`; everything sits under `.ob` (`styles/onboarding.css`).
- **Colour:** a flat white page, black `#0c0b0a`, one yellow `#ffd02e`. No gradient, no sky, no glow. Red (`--m-danger`) only says that something is wrong. Light only.
- **Type:** Geist.
- **Frame:** a black strip with a road, a white bar with the name and the language menu, then the steps beside one bordered form. The main button is yellow with black words; it is the only yellow control on the page.
- **The DJL crew** (`pixel/`): the letters D, J and L drawn on a pixel grid with eyes, hands and feet, each with a small open car. This is the one place the "no decorative illustration" rule below is set aside, on the owner's request. They drive along the strip, one car marks the progress made, and the three stand on the bar and on the main button. Always `aria-hidden`, two steps at 560 ms, still under reduced motion, hidden in print. Nothing else is drawn in pixels except three pieces of food beside the road.
- **Problems** (`fields/`): the browser's own bubbles are off. A field says what is wrong in a full sentence, in red with a sign, once somebody has left it or pressed the button; a right answer gets a tick. Pressing the button with something wrong lists every problem above the form and moves to the first. The button is not greyed out to say "something is missing".
- **Languages:** the four site languages, and 28 first drafts of the setup words only (`@maple/i18n/setup-words`). A draft says that it is one, Arabic, Persian, Hebrew and Urdu run right to left, and the agreement names the English terms as the ones signed.

## Always

- 44px targets, a visible focus outline (2px, 2px away; text fields: 1px on their own border, no glow), 4.5:1 text, keyboard use of everything.
- Sample figures say "Sample".
- No emoji, sparkles, gradient text, decorative illustration or rows of identical cards. (The staff console has three drawn objects for empty pages; see "Staff console".)
