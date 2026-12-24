// What owners ask, by topic. The words are in the catalogs (landing.qa).
export const TOPICS = {
  costs: ["cost", "compare", "payout", "prices"], orders: ["about", "ask", "web", "today", "missed", "refunds"], setup: ["start", "pos", "drivers", "details"],
} as const;
export type Topic = keyof typeof TOPICS;
export type Question = (typeof TOPICS)[Topic][number];
export const TOPIC_ORDER = ["costs", "orders", "setup"] as const satisfies readonly Topic[];
export const ALL_QUESTIONS: readonly Question[] = TOPIC_ORDER.flatMap((topic): readonly Question[] => TOPICS[topic]);
