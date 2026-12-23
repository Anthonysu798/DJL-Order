// CART-014: customer notes reach a kitchen printer and the merchant screen. Strip contact details and links
// (off-platform contact is not allowed, and links are a phishing vector), clean Unicode, cap the length.
import { cleanUnicode } from "../catalog/index.ts";

const URL_LIKE = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|ca|net|org|io|app|ly|me|co|link|xyz|info|biz)\b\S*/giu;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu;
// 7+ digits with common separators: phone numbers in any local style.
const PHONE = /(?:\+?\d[\s().-]*){7,}/gu;
const MARKUP = /[<>[\]{}`]/gu;

export interface CleanedCustomerText {
  readonly text: string | null;
  /** True when anything other than surrounding whitespace was removed. */
  readonly changed: boolean;
}

export function cleanCustomerText(raw: string | null | undefined, maxLength: number): CleanedCustomerText {
  if (raw === null || raw === undefined) return { text: null, changed: false };
  const unicode = cleanUnicode(raw).text;
  const stripped = unicode.replace(EMAIL, "").replace(URL_LIKE, "").replace(PHONE, " ").replace(MARKUP, "").replace(/\s+/gu, " ").trim();
  const capped = Array.from(stripped).slice(0, maxLength).join("").trim();
  return { text: capped.length > 0 ? capped : null, changed: capped !== raw.trim() };
}
