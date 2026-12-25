// The local stand-in: calls nobody and answers from the figures it was handed, so the page can be built and tested
// without a model key. Only wired with dev shortcuts.
import type { AssistantReply, AssistantRequest, OpsAssistant, OpsSuggester, SuggestReply, SuggestRequest } from "./types.ts";

const count = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
const sum = (v: unknown): number => (v && typeof v === "object" ? Object.values(v).reduce<number>((n, x) => n + (typeof x === "number" ? x : 0), 0) : 0);

function answer(request: AssistantRequest): Promise<AssistantReply> {
  let live: Record<string, unknown> = {};
  try { live = (JSON.parse(request.facts) as { live?: Record<string, unknown> }).live ?? {}; } catch { /* the figures are ours; an empty answer is still an answer */ }
  const text = [
    "Practice answer: no model is connected on this machine.",
    `Orders under way: ${sum(live.stages)}. Kinds of open problem: ${count(live.exceptions)}. Switches off: ${count(live.switches_off)}. Restaurants on the board: ${count(live.stores)}.`,
  ].join("\n");
  return Promise.resolve({ text, model: "practice", outcome: "ANSWERED", inputTokens: 0, outputTokens: 0 });
}

/** Makes the reads that need no input (they are reads of our own database, not of a provider), and names the step the
 *  console already offers for the item, so the whole path can be tried on a developer's machine. */
async function suggest(request: SuggestRequest): Promise<SuggestReply> {
  const made: string[] = [];
  let step: unknown = null;
  for (const r of request.reads.filter((x) => x.inputSchema.required.length === 0)) {
    const result = await request.read(r.name, {});
    made.push(r.name);
    try { step ??= (JSON.parse(result.text) as { data?: { console_step?: unknown } }).data?.console_step ?? null; } catch { /* not ours to mend */ }
  }
  const text = ["Practice suggestion: no model is connected on this machine. Follow the runbook line for this kind of item.", `Step: ${typeof step === "string" ? step : "none"}`].join("\n");
  return { text, model: "practice", outcome: "ANSWERED", inputTokens: 0, outputTokens: 0, readsMade: made };
}

export function practiceAssistant(): OpsAssistant & OpsSuggester {
  return { kind: "practice", model: "practice", answer, suggest };
}
