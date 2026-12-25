// The scheduled half of the ops assistant (specs/09 §9): a suggestion written for one open exception, and the month's
// token count. A suggestion is words for a person to read. "Apply" names a step that person already has on the
// exception sheet (09 §4); there is no value here for a capture, a void, a refund, a message or a switch.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";
import { ExceptionAction, ExceptionActionResult } from "./exceptions.ts";

/** The runbook steps a suggestion may point at: the ones `ExceptionAction` has besides taking and closing an item. */
export const SuggestedStep = z.enum(["requery_payment", "mark_pos_confirmed", "redispatch", "requery_delivery"]);
export type SuggestedStep = z.infer<typeof SuggestedStep>;

export const AssistantSuggestion = z.strictObject({
  id: Uuid, exception_id: Uuid,
  /** Shown as plain text: whatever the model wrote, nothing in it becomes a link or markup. */
  text: z.string().min(1).max(2000),
  model: z.string().max(80), created_at: IsoInstant,
  /** Written for an earlier state of the item (it was taken, looked up again or changed since). */
  stale: z.boolean(),
  /** The step "Apply" opens, when the suggestion names the one this kind of item has and it was not used yet. */
  apply: SuggestedStep.nullable(),
  applied: z.boolean(),
  /** The caller's role may act on this item (the same rule as the sheet's buttons): Dismiss and Apply are theirs. */
  may_act: z.boolean(),
});
export type AssistantSuggestion = z.infer<typeof AssistantSuggestion>;

/** None: the assistant is off, has not looked at this item yet, had nothing to add, or its suggestion was dismissed. */
export const SuggestionRead = z.strictObject({ suggestion: AssistantSuggestion.nullable() });
export type SuggestionRead = z.infer<typeof SuggestionRead>;

/** Carrying a suggested step out is the person's own action: the same body, checks and audit as the sheet's button. */
export const SuggestionApply = ExceptionAction;
export type SuggestionApply = z.infer<typeof SuggestionApply>;
export const SuggestionApplied = ExceptionActionResult;

/** WARNED: 80% of the month's tokens are used and every ADMIN was emailed once. STOPPED: all of it is used, so no new
 *  suggestion is asked for until the month ends (asking on the page still works). */
export const AssistantBudget = z.strictObject({
  /** The UTC calendar month, `2026-12`. */
  month: z.string().regex(/^\d{4}-\d{2}$/),
  budget_tokens: z.number().int().min(1), used_tokens: z.number().int().min(0),
  /** Whole percent, not capped at 100. */
  percent: z.number().int().min(0),
  state: z.enum(["OK", "WARNED", "STOPPED"]),
  /** Suggestions written this month, and how many of them someone dismissed. */
  suggestions: z.number().int().min(0), dismissed: z.number().int().min(0),
});
export type AssistantBudget = z.infer<typeof AssistantBudget>;
