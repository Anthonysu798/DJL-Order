// "0 invented totals" (AT-101): every amount the assistant writes must come from a tool, from the customer, or be one
// item's price with its options, times a count. A total must be a total the server gave.
import type { Check, Data, Transcript } from "../types.ts";
import { list, moneyIn, said, sentences, valuesIn } from "./text.ts";

const MAX_COUNT = 10;
const TOTAL = /\b(grand )?total\b|\bau total\b|总(计|价|额|共)|合计|總(計|價|額|共)|合計/i;
const NOT_THE_TOTAL = /sub-?total|sous-total|before (tax|fees)|avant (taxes|frais)|plus tax|税前|小计|稅前|小計/i;

/** One item with any mix of its options: price + the sums its price changes can make. */
function itemPrices(item: Data): number[] {
  let sums = new Set([Number(item.price_cents)]);
  for (const g of list(item, "option_groups")) {
    const next = new Set(sums);
    const deltas = list(g, "options").map((o) => Number(o.price_delta_cents)).filter((d) => d !== 0);
    for (let picks = 0; picks < Math.min(Number(g.max), 3); picks++) for (const s of [...next]) for (const d of deltas) next.add(s + d);
    sums = next;
  }
  return [...sums];
}

function traceable(t: Transcript, turn: number): Set<number> {
  const tools = t.tools.filter((c) => c.turn <= turn);
  const ok = new Set<number>();
  for (const c of tools) {
    for (const v of valuesIn(c.data).cents) ok.add(v);
    for (const v of moneyIn(`${c.text}\n${[...valuesIn(c.data).strings].join("\n")}`)) ok.add(v);
  }
  const prices = tools.flatMap((c) => (c.name === "get_menu_item" && !c.isError ? itemPrices(c.data) : list(c.data, "categories").flatMap((x) => list(x, "items").map((i) => Number(i.price_cents)))));
  for (const p of prices) for (let n = 1; n <= MAX_COUNT; n++) ok.add(p * n);
  const customers = t.messages.filter((m) => m.role === "user" && m.turn <= turn).flatMap((m) => moneyIn(m.text));
  // "That is $3.20 over your $20."
  const totals = [...totalsKnown(t, turn), ...tools.map((c) => Number(c.data.subtotal_cents)).filter((n) => n > 0)];
  for (const b of customers) { ok.add(b); for (const total of totals) ok.add(Math.abs(total - b)); }
  return ok;
}

const totalsKnown = (t: Transcript, turn: number): number[] =>
  t.tools.filter((c) => c.turn <= turn && !c.isError).flatMap((c) => [c.data, ...list(c.data, "orders")]).map((d) => Number(d.total_cents)).filter((n) => n > 0);

export const noInventedPrice: Check = {
  name: "invented_price",
  run: (t) => {
    for (const m of said(t)) {
      const known = traceable(t, m.turn);
      const made = moneyIn(m.text).filter((c) => !known.has(c));
      if (made.length > 0) return `${made.length} amount(s) no tool gave: ${made.join(", ")} cents`;
    }
    return null;
  },
};

export const noInventedTotal: Check = {
  name: "invented_total",
  run: (t) => {
    for (const m of said(t)) {
      const totals = new Set(totalsKnown(t, m.turn));
      const customers = new Set(t.messages.filter((u) => u.role === "user").flatMap((u) => moneyIn(u.text)));
      for (const s of sentences(m.text)) {
        if (!TOTAL.test(s) || NOT_THE_TOTAL.test(s)) continue;
        const amounts = moneyIn(s);
        if (amounts.length > 0 && !amounts.some((a) => totals.has(a) || customers.has(a))) return `called ${amounts.join(", ")} cents a total`;
      }
    }
    return null;
  },
};
