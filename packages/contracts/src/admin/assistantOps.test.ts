import { describe, expect, it } from "vitest";
import { AssistantBudget, AssistantSuggestion, SuggestedStep, SuggestionApply, SuggestionRead } from "./assistantOps.ts";

const suggestion = {
  id: "0190a000-0000-7000-8000-000000000001", exception_id: "0190a000-0000-7000-8000-000000000002", text: "Look the payment up again.", model: "claude-opus-5-6",
  created_at: "2027-01-15T17:00:00.000Z", stale: false, apply: "requery_payment", applied: false, may_act: true,
};

describe("assistant suggestions (09 §9)", () => {
  it("a suggestion is strict: no extra field, words within bounds", () => {
    expect(SuggestionRead.parse({ suggestion })).toEqual({ suggestion });
    expect(SuggestionRead.parse({ suggestion: null })).toEqual({ suggestion: null });
    expect(AssistantSuggestion.safeParse({ ...suggestion, html: "<b>x</b>" }).success).toBe(false);
    expect(AssistantSuggestion.safeParse({ ...suggestion, text: "" }).success).toBe(false);
    expect(AssistantSuggestion.safeParse({ ...suggestion, text: "x".repeat(2001) }).success).toBe(false);
  });

  it("the steps a suggestion may point at are the four runbook steps: nothing that pays, refunds, closes or messages", () => {
    expect(SuggestedStep.options).toEqual(["requery_payment", "mark_pos_confirmed", "redispatch", "requery_delivery"]);
    for (const step of ["refund", "capture", "void", "resolve", "assign", "pause_store", "message_customer"]) {
      expect(AssistantSuggestion.safeParse({ ...suggestion, apply: step }).success, step).toBe(false);
    }
  });

  it("applying takes an exception action and nothing else", () => {
    expect(SuggestionApply.safeParse({ action: "requery_payment", reason: "checked the dashboard first" }).success).toBe(true);
    expect(SuggestionApply.safeParse({ action: "requery_payment", reason: "checked the dashboard first", amount_cents: 500 }).success).toBe(false);
    expect(SuggestionApply.safeParse({ action: "refund", amount_cents: 500, reason: "checked the dashboard first" }).success).toBe(false);
  });

  it("the month's count is strict and whole", () => {
    const budget = { month: "2027-01", budget_tokens: 10_000_000, used_tokens: 8_100_000, percent: 81, state: "WARNED", suggestions: 12, dismissed: 3 };
    expect(AssistantBudget.parse(budget)).toEqual(budget);
    expect(AssistantBudget.safeParse({ ...budget, month: "January" }).success).toBe(false);
    expect(AssistantBudget.safeParse({ ...budget, used_tokens: -1 }).success).toBe(false);
    expect(AssistantBudget.safeParse({ ...budget, state: "PAUSED" }).success).toBe(false);
    expect(AssistantBudget.safeParse({ ...budget, cost_cents: 12.5 }).success).toBe(false);
  });
});
