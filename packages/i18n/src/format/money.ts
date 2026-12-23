// Money display. Amounts arrive from the server as integer cents (JSON numbers); the UI never computes prices
// (AGENTS §5) — it only formats. Currency is always CAD.
import type { Locale } from "../locale/index.ts";

const cache = new Map<string, Intl.NumberFormat>();

function formatter(locale: Locale, signed: boolean): Intl.NumberFormat {
  const key = `${locale}|${signed}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { style: "currency", currency: "CAD", currencyDisplay: "narrowSymbol", signDisplay: signed ? "exceptZero" : "auto" });
    cache.set(key, f);
  }
  return f;
}

export function formatCents(cents: number, locale: Locale, opts: { signed?: boolean } = {}): string {
  if (!Number.isSafeInteger(cents)) throw new TypeError("formatCents expects integer cents");
  // Divide only for display. Integer cents ÷ 100 is exact enough for formatting at 2 decimals.
  return formatter(locale, opts.signed ?? false).format(cents / 100);
}
