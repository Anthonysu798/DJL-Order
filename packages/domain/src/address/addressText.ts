// Street lines, unit and city (05 §3.2): Unicode-cleaned (zero-width, controls, bidi), no markup, one line, capped.
// Unlike kitchen notes (CART-014), digits stay: "Unit 1203 4501 Main St" must survive intact.
import { cleanUnicode } from "../catalog/index.ts";

const MARKUP = /[<>[\]{}`|\\]/gu;

export function cleanAddressText(raw: string | null | undefined, maxLength: number): string | null {
  if (raw === null || raw === undefined) return null;
  const text = Array.from(cleanUnicode(raw).text.replace(MARKUP, "").replace(/\s+/gu, " ").trim()).slice(0, maxLength).join("").trim();
  return text.length > 0 ? text : null;
}
