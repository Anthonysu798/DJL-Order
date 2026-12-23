// Typed translator over a flat key → message map. Keys are the dotted leaf paths of the en-CA catalog, so a typo is a
// type error. Lookups read own properties only; a missing key returns the key itself (visible in QA, never a crash).
import { formatMessage, type MessageVars } from "./format.ts";
import { PSEUDO_CLOSE, PSEUDO_OPEN, pseudoText } from "./pseudo.ts";

// Numeric keys (weekday: { 1: "Monday" }) become "hours.weekday.1", exactly as flattenCatalog writes them.
export type Leaves<T, P extends string = ""> = {
  [K in keyof T & (string | number)]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & (string | number)];

/** Same shape as the source catalog with every leaf a string (what other locales must provide). */
export type CatalogShape<T> = { readonly [K in keyof T]: T[K] extends string ? string : CatalogShape<T[K]> };

export type Translate<K extends string> = (key: K, vars?: MessageVars) => string;
/** Flat messages, as the server hands them to the browser (one locale only). */
export type FlatMessages = Readonly<Record<string, string>>;

const flattened = new WeakMap<object, FlatMessages>();

export function flattenCatalog(catalog: object): FlatMessages {
  const hit = flattened.get(catalog);
  if (hit) return hit;
  const out: Record<string, string> = {};
  const walk = (node: unknown, prefix: string) => {
    if (typeof node === "string") { out[prefix] = node; return; }
    if (node === null || typeof node !== "object") return;
    for (const [k, v] of Object.entries(node)) walk(v, prefix ? `${prefix}.${k}` : k);
  };
  walk(catalog, "");
  const frozen = Object.freeze(out);
  flattened.set(catalog, frozen);
  return frozen;
}

export interface TranslatorOptions {
  /** en-XA pseudo-localization (QA only). */
  readonly pseudo?: boolean;
}

export function createTranslator<K extends string>(messages: FlatMessages, locale: string, options: TranslatorOptions = {}): Translate<K> {
  const lit = options.pseudo ? pseudoText : undefined;
  return (key, vars = {}) => {
    const message = Object.hasOwn(messages, key) ? messages[key] : undefined;
    if (message === undefined) return key;
    // A time ends in "p.m."; at the end of a sentence its full stop is already there.
    const text = formatMessage(message, vars, locale, lit).replaceAll(".m..", ".m.");
    return options.pseudo ? `${PSEUDO_OPEN}${text}${PSEUDO_CLOSE}` : text;
  };
}
