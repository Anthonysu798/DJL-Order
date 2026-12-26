// What the help centre knows: its nine topics, the answers behind each, and the search over those answers. Seven answers
// are the ones the page always had (shop.help.*, ids kept so old #links still land); the rest are in help.faq.*.
// Nothing here answers for a person: a topic leads to written answers, to one of the customer's orders, or to email.
import type { MessageKey } from "@maple/i18n";
import {
  Alert02Icon, BubbleChatIcon, Bug01Icon, Cancel01Icon, Clock01Icon, CreditCardIcon, DeliveryTruck01Icon, SpoonAndForkIcon, UserCircleIcon,
  type IconGlyph,
} from "@maple/ui";

/** The answers the page had before the redesign; their words stay in shop.help.*. */
const FIRST = ["fees", "charged", "cancel", "wrong", "allergy", "chat", "ranking"] as const;
const ADDED = ["track", "late", "refund", "twice", "receipt", "change", "credits", "signin", "addresses", "data", "profile", "bug"] as const;
type FirstId = (typeof FIRST)[number];
type AddedId = (typeof ADDED)[number];
export type QuestionId = FirstId | AddedId;

/** Shown before a topic or a search narrows the list: the questions people ask most. */
export const COMMON: readonly QuestionId[] = FIRST;
export const ALL_QUESTIONS: readonly QuestionId[] = [...FIRST, ...ADDED];
export const isQuestion = (id: string): id is QuestionId => (ALL_QUESTIONS as readonly string[]).includes(id);

const isFirst = (id: QuestionId): id is FirstId => (FIRST as readonly string[]).includes(id);
export const questionKey = (id: QuestionId): MessageKey => (isFirst(id) ? `shop.help.${id}.q` : `help.faq.${id}.q`);
export const answerKey = (id: QuestionId): MessageKey => (isFirst(id) ? `shop.help.${id}.a` : `help.faq.${id}.a`);

export type LinkName = "orders" | "refunds" | "credits" | "account" | "addresses";
/** Where an answer sends the reader next. `legal` links keep the language the address starts with. */
export const LINKS: Readonly<Record<LinkName, { readonly href: string; readonly legal?: true }>> = {
  orders: { href: "/account/orders" }, refunds: { href: "/legal/refunds", legal: true }, credits: { href: "/account/credits" },
  account: { href: "/account" }, addresses: { href: "/account/addresses" },
};
export const QUESTION_LINK: Readonly<Partial<Record<QuestionId, LinkName>>> = {
  track: "orders", receipt: "orders", refund: "refunds", credits: "credits", signin: "account", addresses: "addresses", data: "account",
};

export const TOPIC_KEYS = ["food", "where", "pay", "cancel", "delivery", "account", "bug", "allergy", "other"] as const;
export type TopicKey = (typeof TOPIC_KEYS)[number];

export interface Topic {
  readonly key: TopicKey;
  readonly icon: IconGlyph;
  readonly questions: readonly QuestionId[];
  /** The topic is about one order: "report" sends it to that order's help page, "order" to the order page itself
   *  (where its status and the cancel button are). */
  readonly orders?: "report" | "order";
  /** The 911 notice comes first. */
  readonly urgent?: true;
  /** The answer is a person: offer the email first. */
  readonly email?: true;
}

export const TOPICS: readonly Topic[] = [
  { key: "food", icon: SpoonAndForkIcon, questions: ["wrong", "refund"], orders: "report" },
  { key: "where", icon: Clock01Icon, questions: ["track", "late"], orders: "order" },
  { key: "pay", icon: CreditCardIcon, questions: ["charged", "twice", "refund", "receipt", "fees", "credits"], orders: "report" },
  { key: "cancel", icon: Cancel01Icon, questions: ["cancel", "change"], orders: "order" },
  { key: "delivery", icon: DeliveryTruck01Icon, questions: ["late", "refund"], orders: "report" },
  { key: "account", icon: UserCircleIcon, questions: ["signin", "addresses", "data", "profile"] },
  { key: "bug", icon: Bug01Icon, questions: ["bug"], email: true },
  { key: "allergy", icon: Alert02Icon, questions: ["allergy"], orders: "report", urgent: true },
  { key: "other", icon: BubbleChatIcon, questions: ["chat", "ranking", "fees"], email: true },
];
export const topicOf = (key: TopicKey): Topic => TOPICS.find((t) => t.key === key) ?? (TOPICS[0] as Topic);

/** Lower case, accents off ("débité" is found by "debite"), full-width forms narrowed. */
export const fold = (text: string): string => text.normalize("NFKD").replace(/\p{M}+/gu, "").toLocaleLowerCase();

export interface SearchEntry { readonly id: QuestionId; readonly question: string; readonly answer: string }

/** The answers that hold every word of the query, those with all of them in the question first. Runs in the browser
 *  over the words already on the page: nothing typed here is sent anywhere. */
export function searchAnswers(query: string, entries: readonly SearchEntry[]): readonly QuestionId[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const hits = entries.flatMap((e) => {
    const question = fold(e.question);
    const both = `${question} ${fold(e.answer)}`;
    if (!words.every((w) => both.includes(w))) return [];
    return [{ id: e.id, inQuestion: words.every((w) => question.includes(w)) }];
  });
  return [...hits.filter((h) => h.inQuestion), ...hits.filter((h) => !h.inQuestion)].map((h) => h.id);
}
