# M8 — Internationalization to production level

Stands in for plan mode (CLAUDE.md: work touching `01` and `06`). Spec: `07` §8, `10` LEGAL-006, `06` §5/§8, `11` EC-008/EC-186.

## Audit (2026-12-21)
| # | Finding | Impact |
|---|---|---|
| A1 | Every page ships **all** catalogs to the browser (`I18nProvider` → `getTranslator` → `CATALOGS`, ~160 KB raw) | slower first load on phones |
| A2 | `formatMessage` re-parses on every call, builds a new `Intl.PluralRules`/`NumberFormat` per call; date formatters uncached | jank on long lists (order board) |
| A3 | `formatMessage` **throws** on an unbalanced brace; `formatClock` throws on an invalid date or time zone | one bad translation or row crashes a page |
| A4 | Variables looked up with `vars[name]`: `{constructor}` would print a function | defence in depth |
| A5 | `negotiateLocale` ignores q-values and `*`, unbounded header, Traditional Chinese tags fall to Simplified | wrong language; header abuse |
| A6 | No `/fr` `/zh` URL prefixes (07 §8); agents cannot hand out a link in the chat's language | spec gap |
| A7 | Language switch only in the merchant menu; customers on checkout / tracking / sign-in cannot switch | UX gap |
| A8 | Guest orders create a user with the default `en-CA`: SMS/email always English; sign-in codes hard-coded `en-CA`; merchant SMS hard-coded `en-CA` | LEGAL-006, wrong language |
| A9 | Locale list duplicated in contracts (3 copies), i18n and a DB CHECK | drift when adding a language |
| A10 | Hard-coded UI strings (see subagent report, fixed in §4) | untranslated UI |
| A11 | No pseudo-locale (07 §8 `en-XA`), no test that catches hard-coded strings | regressions |
| A12 | Modifier lists joined with ", " in every language | wrong in Chinese ("、") |

## Decisions
- **Add Traditional Chinese (`zh-Hant`)** as the fourth locale, machine-drafted and flagged like fr-CA. Canada's Cantonese- and Taiwanese-reading community is a core pilot segment (PRD "Chinese-language community focus"); browsers sending `zh-TW`/`zh-HK`/`zh-MO`/`zh-Hant` get it.
- One locale registry: `packages/contracts` `LOCALE_CODES`; i18n, MCP inputs and the DB CHECK follow it (migration 0022).
- Detection (07 §8): URL prefix > cookie (explicit choice) > account locale > `Accept-Language` > `en-CA`. Prefixes `/en`, `/fr`, `/zh` (Simplified), `/zh-hant`, case-insensitive; the proxy rewrites to the plain path and passes the locale in a request header it always overwrites (client-sent copies are dropped).
- The browser receives only the active locale's catalog, with English filled in for any missing key; server code keeps all catalogs.
- Formatting never throws: bad message → raw text (dev warning); bad date → "—"; bad time zone → `America/Toronto`.
- Orders remember the language they were placed in (`checkouts.locale`, guest user locale); notifications use it. Merchant SMS uses the store owner's language.
- MCP: tool text in the tool's `locale`; descriptions stay English (agent-facing); checkout links carry the locale prefix (`/zh/c/<id>#k=…`).
- Agent descriptions, logs, error `message` fields stay English (operator-facing); every customer- or merchant-visible string goes through catalogs, error codes map to catalog copy.

## Work
1. **Engine** (`packages/i18n`): compiled-message cache (bounded), Intl caches, no-throw, own-property vars, `formatList`, `formatDate*` guards, fallback merge, pseudo-locale `en-XA` (tests/dev only), q-value negotiation with caps, `localeFromPath`.
2. **Registry + data**: contracts `LOCALE_CODES`; migration 0023 (0022 went to M7) (users/checkouts locale CHECK incl. zh-Hant, `checkouts.locale`); spec 01 updated.
3. **Catalogs**: zh-Hant (all namespaces); keys for every hard-coded string found; parity enforced by type + test.
4. **Web**: provider gets one catalog; `proxy.ts` prefixes; customer `LanguageSwitcher` (checkout, tracking, sign-in); `html lang`; save locale on checkout + account; replace hard-coded strings.
5. **Server edges**: API reads request locale for sign-in codes; checkout stores locale; worker renders in order locale; merchant SMS in owner's locale; MCP checkout link prefix.
6. **Tests**: parity/ICU-compiles for every message × locale; plural categories; no HTML / markdown / bidi / zero-width in catalogs; injection (values with `{}`/`#`/HTML stay literal); prototype keys; header bombs; cookie/prefix spoofing; proxy path edge cases (`/zh//x`, `/ZH`, `/zhx`); performance budget; client bundle has one locale; source scan for JSX literals; pseudo-locale render of checkout; notification locale integration test.
7. **Verify**: `pnpm check`, `test:int`, `test:mcp`, browser in all 4 locales (375/1280, light/dark), DECISIONS-LOG, spec 07 §8 / 01 updates.

## Status (2026-12-21): done
- All 7 work items shipped. `pnpm check` green (typecheck, lint, check:arch, unit); `test:int` 123/123 (incl. `orderLocale` EC-231…233); `test:mcp` OK; proxy EC-226…229, MCP EC-230.
- Browser: `/zh/m` today, `/fr/m/hours`, `/zh-hant/c/<id>` checkout (machine-drafted notice, store-zone time), `/fr/c/<id>` at 375 px (no overflow, `lang=fr-CA`, "12,50 $"), `/zh-hant/<missing>` localized 404. No catalog in any client JS chunk; only the page's locale is inlined.
- Extra fixes found on the way: `users.version` bump missing in locale writes; widget showMenu sent merchant name (RT-001) → slug; checkout/tracking times used the browser zone → store zone.

## Out of scope (logged)
- Professional translation review (fr-CA, zh-Hant) — human task before QC / public launch.
- Localized menu item names (`name_i18n`) in quotes — needs a quote-body change; tracked as P1.
- Right-to-left scripts — `dir` helper added so a future locale works, no RTL locale shipped.
- English left in provider-facing text: Square kitchen-ticket note (read by staff, store language not yet modelled), Stripe Connect `locales: ["en-CA"]` (Stripe's own dashboard copy). The delivery option label is localized at the MCP edge (`agent.delivery.label`, done by the M7 session); the web checkout does not show it.
- Browser time inputs follow the browser's UI language, not the page (`<input type=time>` shows "12:00 AM" on a French page); platform behaviour.
