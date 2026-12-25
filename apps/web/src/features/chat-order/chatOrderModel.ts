// What /chat shows that is not a sentence: where each assistant's app is, which examples drift past, and the amounts of
// the example order.
import type { MessageKey } from "@maple/i18n";

export interface AssistantLinks { readonly chatgpt: string | null; readonly claude: string | null }

/** Set once the app is listed with an assistant. Anything but a plain https address counts as not set, so the page says
 * "not open to everyone yet" instead of linking nowhere. */
export const assistantLink = (value: string | undefined): string | null => (value?.startsWith("https://") ? value : null);

/** Which mark sits on an example: they alternate so both assistants are seen, the sentence works in either. */
export type Assistant = "gpt" | "cld";
export interface Ask { readonly who: Assistant; readonly key: MessageKey }

export const ASKS: readonly Ask[] = [
  { who: "gpt", key: "shop.home.prompts.one" }, { who: "cld", key: "chatOrder.asks.five" },
  { who: "gpt", key: "shop.home.prompts.three" }, { who: "cld", key: "chatOrder.asks.four" },
  { who: "cld", key: "chatOrder.asks.seven" }, { who: "gpt", key: "shop.home.prompts.two" },
  { who: "cld", key: "chatOrder.asks.six" }, { who: "gpt", key: "chatOrder.asks.eight" },
];

/** The second row shows the same examples starting halfway, so the two rows never line up. */
export function fromHalf<T>(list: readonly T[]): readonly T[] {
  const half = Math.floor(list.length / 2);
  return [...list.slice(half), ...list.slice(0, half)];
}

/** A fixed example, so its amounts are written here and only formatted: 2 × $6.25, the $1 fee, 13% HST. */
export const SAMPLE = { quantity: 2, food: 1250, fee: 100, tax: 176, total: 1526, rate: 0.13 } as const;
