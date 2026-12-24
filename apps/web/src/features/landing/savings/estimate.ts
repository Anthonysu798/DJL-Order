// The calculator's sums: what a month of orders leaves a restaurant here and at a marketplace's commission. An estimate for a
// sales page, in whole cents; it prices nothing (AGENTS §5). Stripe takes 2.9% + 30¢ of everything the customer pays:
// the food, our $1 and 13% Ontario HST on both (specs/04 §3.2).
export interface Plan { readonly orders: number; readonly averageDollars: number; readonly commissionPercent: number }
export interface Estimate {
  /** Left of one order, in cents. */
  readonly here: number; readonly there: number;
  /** Difference in a month, in cents. Below zero, the other side leaves more. */
  readonly monthly: number;
}
const CARD_PER_MILLE = 29, CARD_FIXED = 30, OUR_FEE = 100, WITH_TAX_PERCENT = 113;
/** Chart tops people read at a glance, in cents. */
const TOPS = [2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 60, 80, 100, 150, 200, 300, 400, 600, 800, 1000, 1500, 2000, 3000].map((k) => k * 100_000);
const LARGEST = 3000 * 100_000;

export function estimate({ orders, averageDollars, commissionPercent }: Plan): Estimate {
  const price = averageDollars * 100;
  const paid = Math.round(((price + OUR_FEE) * WITH_TAX_PERCENT) / 100);
  const here = price - Math.round((paid * CARD_PER_MILLE) / 1000) - CARD_FIXED, there = price - Math.round((price * commissionPercent) / 100);
  return { here, there, monthly: orders * (here - there) };
}
export const chartTop = (e: Estimate, orders: number): number => TOPS.find((top) => top >= Math.max(e.here, e.there) * orders * 12) ?? LARGEST;

const whole = new Map<string, Intl.NumberFormat>();
/** Whole dollars, as people say them. */
export function dollars(cents: number, locale: string): string {
  let f = whole.get(locale);
  if (!f) { f = new Intl.NumberFormat(locale, { style: "currency", currency: "CAD", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }); whole.set(locale, f); }
  return f.format(Math.round(cents / 100));
}
/** "$150K", or "150 k$" where the sign comes last. Written here because browsers and Node shorten numbers differently, and the
 * server's text must be the browser's. */
export function thousands(cents: number, locale: string): string {
  const text = dollars(Math.round(cents / 1000), locale);
  return text.endsWith("$") ? `${text.slice(0, -1)}k$` : `${text}K`;
}
