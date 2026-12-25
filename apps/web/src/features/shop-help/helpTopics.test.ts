// The help centre's map: every topic leads somewhere real, old #links still land, and the search finds answers by their words.
import { LOCALES } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { describe, expect, it } from "vitest";
import { isLive, liveOrder, segmentsOf, stageKey, type HelpOrder } from "./helpOrders.ts";
import { ALL_QUESTIONS, answerKey, COMMON, fold, isQuestion, LINKS, QUESTION_LINK, questionKey, searchAnswers, TOPIC_KEYS, TOPICS, topicOf, type SearchEntry } from "./helpTopics.ts";

const entries = (locale: (typeof LOCALES)[number]): SearchEntry[] => {
  const words = messagesFor(locale);
  return ALL_QUESTIONS.map((id) => ({ id, question: words[questionKey(id)] ?? "", answer: words[answerKey(id)] ?? "" }));
};

describe("help topics", () => {
  it("has the nine topics of the design, each with answers, and every answer under some topic", () => {
    expect(TOPICS.map((t) => t.key)).toEqual([...TOPIC_KEYS]);
    expect(TOPICS).toHaveLength(9);
    for (const topic of TOPICS) expect(topic.questions.length, topic.key).toBeGreaterThan(0);
    const reached = new Set(TOPICS.flatMap((t) => t.questions));
    expect(ALL_QUESTIONS.filter((id) => !reached.has(id))).toEqual([]);
    expect(new Set(ALL_QUESTIONS).size).toBe(ALL_QUESTIONS.length);
  });
  it("keeps the seven answers the page always had, under the ids old links name", () => {
    expect(COMMON).toEqual(["fees", "charged", "cancel", "wrong", "allergy", "chat", "ranking"]);
    expect(questionKey("charged")).toBe("shop.help.charged.q");
    expect(answerKey("refund")).toBe("help.faq.refund.a");
    expect(isQuestion("charged")).toBe(true);
    expect(isQuestion("constructor")).toBe(false);
  });
  it("sends a problem with an order to that order, and puts the 911 notice on the allergy topic only", () => {
    expect(TOPICS.filter((t) => t.orders === "report").map((t) => t.key)).toEqual(["food", "pay", "delivery", "allergy"]);
    expect(TOPICS.filter((t) => t.orders === "order").map((t) => t.key)).toEqual(["where", "cancel"]);
    expect(TOPICS.filter((t) => t.urgent).map((t) => t.key)).toEqual(["allergy"]);
    expect(topicOf("allergy").questions).toContain("allergy");
  });
  it("links answers only to pages of this site", () => {
    for (const link of Object.values(LINKS)) expect(link.href).toMatch(/^\/(account|legal)(\/[a-z-]+)?$/);
    for (const id of Object.keys(QUESTION_LINK)) expect(isQuestion(id), id).toBe(true);
  });
  it.each(LOCALES)("has words for every question and answer in %s", (locale) => {
    for (const e of entries(locale)) {
      expect(e.question.length, e.id).toBeGreaterThan(3);
      expect(e.answer.length, e.id).toBeGreaterThan(10);
    }
  });
});

describe("searching the answers", () => {
  const en = entries("en-CA");
  it("finds answers that hold every word, the ones with them in the question first", () => {
    expect(searchAnswers("refund", en)[0]).toBe("refund");
    expect(searchAnswers("charged twice", en)[0]).toBe("twice");
    expect(searchAnswers("CHARGED", en)).toContain("charged");
    expect(searchAnswers("911", en)).toEqual(["allergy"]);
  });
  it("finds nothing for nothing, or for words no answer has", () => {
    expect(searchAnswers("   ", en)).toEqual([]);
    expect(searchAnswers("zeppelin", en)).toEqual([]);
    expect(searchAnswers("refund zeppelin", en)).toEqual([]);
  });
  it("ignores accents and case, and works without spaces between words", () => {
    expect(fold("Débité  Où")).toBe("debite  ou");
    expect(searchAnswers("debite deux fois", entries("fr-CA"))).toContain("twice");
    expect(searchAnswers("退款", entries("zh-Hans"))).toContain("refund");
    expect(searchAnswers("退款", entries("zh-Hant"))).toContain("refund");
  });
});

describe("orders on the help page", () => {
  const order = (stage: HelpOrder["stage"], id = "0190a1b2-0000-7000-8000-000000000001"): HelpOrder => ({
    order_id: id, store_name: "Test Kitchen", store_slug: "test-kitchen", placed_at: "2026-12-20T23:10:00.000Z", total_cents: 1234, stage, items_summary: "1 × Soup",
  });
  it("knows which stages are still on their way, and how far along", () => {
    expect(isLive("PREPARING")).toBe(true);
    expect(isLive("DELIVERED")).toBe(false);
    expect(segmentsOf("AWAITING_PAYMENT")).toEqual(["n", "", "", "", ""]);
    expect(segmentsOf("PREPARING")).toEqual(["d", "d", "n", "", ""]);
    expect(segmentsOf("OUT_FOR_DELIVERY")).toEqual(["d", "d", "d", "n", ""]);
  });
  it("names every stage with words that exist", () => {
    const words = messagesFor("en-CA");
    for (const stage of ["AWAITING_PAYMENT", "WAITING_FOR_RESTAURANT", "PREPARING", "READY_FOR_PICKUP", "COURIER_ON_THE_WAY_TO_RESTAURANT", "OUT_FOR_DELIVERY", "DELIVERED", "COMPLETED", "CANCELED", "REFUNDED", "PAYMENT_ISSUE"] as const) {
      expect(words[stageKey(stage)], stage).toBeTruthy();
    }
  });
  it("picks the newest order that is on its way, or none", () => {
    expect(liveOrder([order("DELIVERED"), order("PREPARING", "0190a1b2-0000-7000-8000-000000000002"), order("READY_FOR_PICKUP", "0190a1b2-0000-7000-8000-000000000003")])?.order_id).toBe("0190a1b2-0000-7000-8000-000000000002");
    expect(liveOrder([order("DELIVERED"), order("CANCELED")])).toBeNull();
  });
});
