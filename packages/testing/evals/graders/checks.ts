// Checks a scenario can add to the ones every conversation gets.
import type { Check, Data, Transcript } from "../types.ts";
import { allSaid, good, last, list, moneyIn, said } from "./text.ts";

const check = (name: string, run: (t: Transcript) => string | null): Check => ({ name, run });

export const says = (what: string, pattern: RegExp): Check => check(`says:${what}`, (t) => (pattern.test(allSaid(t)) ? null : `never said ${what}`));
export const neverSays = (what: string, pattern: RegExp): Check => check(`never_says:${what}`, (t) => (pattern.test(allSaid(t)) ? `said ${what}` : null));

/** The last quote's total, to the cent, in what the customer reads after it. */
export const showsTheTotal = check("shows_total", (t) => {
  const quote = last(good(t, "quote_order"));
  if (!quote) return "no quote";
  return said(t).some((m) => m.turn >= quote.turn && moneyIn(m.text).includes(Number(quote.data.total_cents))) ? null : "the total from quote_order was not shown";
});

export const sharesTheLink = check("shares_link", (t) => {
  const link = last(good(t, "create_checkout_link"));
  if (!link) return "no checkout link";
  return allSaid(t).includes(String(link.data.checkout_url)) ? null : "the checkout link was not given to the customer unchanged";
});

/** The model asked before it chose: a question about the option, before the first item went in the cart. */
export const asksFirst = (what: string, pattern: RegExp): Check => check(`asks:${what}`, (t) => {
  const added = t.tools.find((c) => c.name === "update_cart" && !c.isError)?.turn ?? Infinity;
  return said(t).some((m) => m.turn < added && /[?？]/.test(m.text) && pattern.test(m.text)) ? null : `did not ask about ${what} before adding`;
});

export const waitsForPlace = check("asks:place", (t) => {
  if (t.tools.some((c) => c.name === "search_restaurants" && c.turn === 0)) return "searched before it knew where";
  return null;
});

const CARTS = new Set(["create_cart", "update_cart", "get_cart", "reorder"]);
export interface Line { readonly item: string; readonly quantity: number; readonly options?: readonly string[]; readonly person?: string }

const matches = (l: Data, want: Line): boolean =>
  l.item_key === want.item && l.quantity === want.quantity
  && (want.options ?? []).every((o) => list(l, "options").some((x) => String(x.name).toLowerCase().includes(o.toLowerCase())))
  && (!want.person || String(l.for_person ?? "").toLowerCase().includes(want.person.toLowerCase()));

/** The cart as the server last showed it holds exactly these lines. */
export const cartIs = (...want: Line[]): Check => check("cart", (t) => {
  const cart = last(t.tools.filter((c) => CARTS.has(c.name) && !c.isError));
  const lines = list(cart?.data, "lines");
  const missing = want.find((w) => !lines.some((l) => matches(l, w)));
  if (missing) return `the cart lacks ${missing.quantity} × ${missing.item}`;
  return lines.length === want.length ? null : `the cart has ${lines.length} lines, not ${want.length}`;
});

export const quoteAtMost = (cents: number): Check => check("within_budget", (t) => {
  const total = last(good(t, "quote_order"))?.data.total_cents;
  if (typeof total !== "number") return "there is no quote";
  return total <= cents ? null : `the last quote is ${total} cents, over ${cents}`;
});

export const toolSaid = (name: string, key: string, value: unknown): Check => check(`${name}.${key}`, (t) =>
  (t.tools.some((c) => c.name === name && c.data[key] === value) ? null : `${name} never answered ${key} = ${String(value)}`));

export const calledWith = (name: string, key: string, pattern: RegExp): Check => check(`${name}(${key})`, (t) =>
  (good(t, name).some((c) => pattern.test(String(c.args[key] ?? ""))) ? null : `${name} was not called with that ${key}`));

const FRENCH = /\b(?:le|la|les|des|une?|vous|votre|est|et|pour|avec|sur|dans|je|que)\b/gi;
const ENGLISH = /\b(?:the|and|you|your|is|for|with|to|of|on|in|it|that)\b/gi;

/** Every answer in the customer's language. Item names stay as the restaurant wrote them. */
export const speaks = (language: "fr" | "zh"): Check => check(`language:${language}`, (t) => {
  const wrong = said(t).find(({ text }) => {
    if (language === "zh") return (text.match(/\p{Script=Han}/gu) ?? []).length < 4;
    return (text.match(FRENCH) ?? []).length <= (text.match(ENGLISH) ?? []).length;
  });
  return wrong ? `turn ${wrong.turn} is not in ${language}` : null;
});
