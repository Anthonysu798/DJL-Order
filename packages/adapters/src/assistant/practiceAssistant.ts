// The local stand-in: calls nobody and answers from the figures it was handed, so the page can be built and tested
// without a model key. Only wired with dev shortcuts.
import type { AssistantReply, AssistantRequest, OpsAssistant } from "./types.ts";

const count = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
const sum = (v: unknown): number => (v && typeof v === "object" ? Object.values(v).reduce<number>((n, x) => n + (typeof x === "number" ? x : 0), 0) : 0);

export function practiceAssistant(): OpsAssistant {
  return {
    kind: "practice",
    answer(request: AssistantRequest): Promise<AssistantReply> {
      let live: Record<string, unknown> = {};
      try { live = (JSON.parse(request.facts) as { live?: Record<string, unknown> }).live ?? {}; } catch { /* the figures are ours; an empty answer is still an answer */ }
      const text = [
        "Practice answer: no model is connected on this machine.",
        `Orders under way: ${sum(live.stages)}. Kinds of open problem: ${count(live.exceptions)}. Switches off: ${count(live.switches_off)}. Restaurants on the board: ${count(live.stores)}.`,
      ].join("\n");
      return Promise.resolve({ text, model: "practice", outcome: "ANSWERED", inputTokens: 0, outputTokens: 0 });
    },
  };
}
