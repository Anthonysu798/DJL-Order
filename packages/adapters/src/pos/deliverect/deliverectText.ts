// Text and keys from Deliverect: data, never instructions. What the database can't hold (NUL, half a character) goes here;
// markup, links and tricks are screened later, where every till's menu is (core/catalog).
import { createHash } from "node:crypto";
import { z } from "zod";

const HALF_CHARACTER = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Cut to size instead of refused: one long description must not cost the restaurant its whole menu. */
export const cut = (max: number) => z.string().transform((s) => Array.from(s.slice(0, max * 2).replaceAll("\u0000", "").replace(HALF_CHARACTER, "")).slice(0, max).join(""));

/** Ids of theirs are 24 hex characters in every example; their docs don't promise it. */
export const LinkId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

/** A PLU as part of one of our stable keys. Theirs may hold anything ("DRN-03###"); ours may not. */
export const keyPart = (plu: string): string => (/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(plu) ? plu : `x${createHash("sha256").update(plu, "utf8").digest("hex").slice(0, 24)}`);

/** The same option can sit in several groups; its row in external_mappings names both. The order needs only the PLU. */
export const optionId = (groupPlu: string, plu: string): string => JSON.stringify([groupPlu, plu]);
export function pluOfOption(externalId: string): string | null {
  try {
    const v: unknown = JSON.parse(externalId);
    return Array.isArray(v) && v.length === 2 && typeof v[1] === "string" ? v[1] : null;
  } catch { return null; }
}

/** Their ids are keys of an object: "constructor" is an id nobody has, never something the language brings along (RT-061). */
export const entryAt = <T>(entries: Readonly<Record<string, T>>, id: string): T | undefined => (Object.hasOwn(entries, id) ? entries[id] : undefined);
