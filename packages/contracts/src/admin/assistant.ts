// The console's assistant (specs/09 §9a): an ADMIN asks about the network in words and gets an answer written from the
// live figures. It reads; it changes nothing. Nothing typed here is stored.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

const text = (max: number) => z.string().trim().min(1).max(max);
export const AssistantTurn = z.strictObject({ role: z.enum(["user", "assistant"]), text: text(6000) });
export type AssistantTurn = z.infer<typeof AssistantTurn>;

export const AssistantAsk = z.strictObject({
  question: text(1000),
  /** Earlier turns of this conversation, oldest first. Kept by the page, not by us. */
  history: z.array(AssistantTurn).max(12).default([]),
});
export type AssistantAsk = z.infer<typeof AssistantAsk>;

export const AssistantAnswer = z.strictObject({
  answer: z.string().max(20000),
  /** DECLINED: the model would not answer. CUT_SHORT: the answer ran out of room. */
  outcome: z.enum(["ANSWERED", "DECLINED", "CUT_SHORT"]),
  model: z.string().max(80),
  /** When the figures behind the answer were read. */
  as_of: IsoInstant,
});
export type AssistantAnswer = z.infer<typeof AssistantAnswer>;

/** OFF: the switch `ops.ai_assistant` is off. NOT_CONNECTED: no model key on this server. PRACTICE: local stand-in. */
export const AssistantStatus = z.strictObject({ state: z.enum(["READY", "PRACTICE", "NOT_CONNECTED", "OFF"]) });
export type AssistantStatus = z.infer<typeof AssistantStatus>;
