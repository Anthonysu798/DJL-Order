// The first name somebody types to join (EC-250). Restaurants print it and assistants read it, so it has to be a name: no
// link, no number to call, no request. Anything else is refused, never shortened into something that looks harmless.
import { cleanCustomerText, FOR_PERSON_MAX } from "../cart/index.ts";
import { isPersonName } from "../catalog/index.ts";

/** A first name, perhaps a last one. More words are a sentence. */
const MAX_WORDS = 4;

export function groupMemberName(raw: string): string | null {
  const { text } = cleanCustomerText(raw, FOR_PERSON_MAX);
  return text && /\p{L}/u.test(text) && text.split(" ").length <= MAX_WORDS && isPersonName(raw) && isPersonName(text) ? text : null;
}

/** "Mei", "mei " and "MEI" are one person on a list. */
export const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
