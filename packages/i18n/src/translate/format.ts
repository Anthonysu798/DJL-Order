// ICU message subset: `{name}`, `{n, plural, =0 {…} one {# …} other {# …}}`, `{x, select, a {…} other {…}}`, `'{'` and `''`
// escapes. No runtime dependency. Each message is compiled once (bounded cache) and Intl objects are cached per locale, so
// long lists (order board, menus) do not re-parse or re-create formatters on every render (M8 A2).
// Formatting never throws (M8 A3): a malformed message renders as its raw text; catalog tests reject malformed ones.
// Variable values are inserted as plain text and are never parsed as ICU (injection-safe), and only own properties are
// read, so `{constructor}` cannot reach Object.prototype (M8 A4).
import { compileMessage, type Choice, type Part } from "./compile.ts";

export type MessageVars = Readonly<Record<string, string | number>>;
/** Optional transform for literal text (pseudo-locale); variable values are never transformed. */
export type LiteralTransform = (text: string) => string;

const FALLBACK_INTL_LOCALE = "en-CA";
const numberFormats = new Map<string, Intl.NumberFormat>();
const pluralRules = new Map<string, Intl.PluralRules>();

function cached<T>(cache: Map<string, T>, locale: string, make: (l: string) => T): T {
  let value = cache.get(locale);
  if (!value) {
    try { value = make(locale); } catch { value = make(FALLBACK_INTL_LOCALE); } // invalid tag: never crash a render
    cache.set(locale, value);
  }
  return value;
}

const numberFormat = (locale: string) => cached(numberFormats, locale, (l) => new Intl.NumberFormat(l));
const pluralRule = (locale: string) => cached(pluralRules, locale, (l) => new Intl.PluralRules(l));

function own(vars: MessageVars, name: string): string | number | undefined {
  return Object.hasOwn(vars, name) ? vars[name] : undefined;
}

function scalar(value: string | number | undefined, name: string, locale: string): string {
  if (value === undefined) return `{${name}}`; // visible in QA, never a crash
  return typeof value === "number" ? numberFormat(locale).format(value) : value;
}

function choose(p: Choice, vars: MessageVars, locale: string): { readonly branch: readonly Part[]; readonly pound: string | null } {
  const value = own(vars, p.name);
  if (p.kind === "select") return { branch: (value !== undefined ? p.options.get(String(value)) : undefined) ?? p.other, pound: null };
  const n = typeof value === "number" ? value : value === undefined ? Number.NaN : Number(value);
  if (!Number.isFinite(n)) return { branch: p.other, pound: scalar(value, p.name, locale) };
  return { branch: p.options.get(`=${n}`) ?? p.options.get(pluralRule(locale).select(n)) ?? p.other, pound: numberFormat(locale).format(n) };
}

function render(parts: readonly Part[], vars: MessageVars, locale: string, pound: string | null, lit: LiteralTransform | undefined): string {
  let out = "";
  for (const p of parts) {
    if (typeof p === "string") out += lit ? lit(p) : p;
    else if (p.kind === "pound") out += pound ?? "#";
    else if (p.kind === "arg") out += scalar(own(vars, p.name), p.name, locale);
    else {
      const picked = choose(p, vars, locale);
      out += render(picked.branch, vars, locale, picked.pound ?? pound, lit);
    }
  }
  return out;
}

export function formatMessage(message: string, vars: MessageVars, locale: string, lit?: LiteralTransform): string {
  const parts = compileMessage(message);
  if (parts === null) return message; // malformed: show the raw text rather than break the page
  return render(parts, vars, locale, null, lit);
}
