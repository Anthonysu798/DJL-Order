// The assistant on the Claude API. Asking (09 §9a) is one Messages request with no tools: the figures travel in the
// user turn as a separate block, after the fixed instructions. A suggestion (09 §9) is a short loop: the model may ask
// for the reads it was given, we carry them out and send the results back, until it writes its answer.
// Docs: https://platform.claude.com/docs/en/api/messages,
// https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls,
// https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons and
// https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback
import Anthropic from "@anthropic-ai/sdk";
import { AssistantError, type AssistantReply, type AssistantRequest, type AssistantSpent, type OpsAssistant, type OpsSuggester, type SuggestReply, type SuggestRequest } from "./types.ts";

export interface ClaudeAssistantConfig {
  readonly apiKey: string;
  /** Tests point this at a local stub. */
  readonly baseUrl?: string;
}

const MODEL = "claude-opus-5-6";
// Thinking counts toward this; answers are a few paragraphs.
const MAX_TOKENS = 8000;
// A suggestion is a few requests in a worker tick that has to end: each one gets less time than a question does.
const SUGGEST_TIMEOUT_MS = 45_000;
// A declined request is tried once more on the model the API picks for that kind of refusal.
const SHARED = { model: MODEL, max_tokens: MAX_TOKENS, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "medium" } } as const;

function failure(e: unknown, spent?: AssistantSpent): AssistantError {
  if (e instanceof Anthropic.RateLimitError) return new AssistantError("BUSY", 429, spent);
  if (e instanceof Anthropic.BadRequestError) return new AssistantError("REJECTED", 400, spent);
  if (e instanceof Anthropic.APIConnectionError) return new AssistantError("UNAVAILABLE", null, spent);
  if (e instanceof Anthropic.APIError) return new AssistantError("UNAVAILABLE", typeof e.status === "number" ? e.status : null, spent);
  return new AssistantError("UNAVAILABLE", null, spent);
}

/** What one response cost. With a fallback the top-level usage covers only the attempt that answered; `iterations`
 *  lists every attempt, the declined one too. Cached input is input all the same. */
function tokensOf(usage: Anthropic.Beta.BetaUsage): AssistantSpent {
  const side = (u: { input_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }) =>
    u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const attempts = usage.iterations ?? [];
  if (attempts.length === 0) return { inputTokens: side(usage), outputTokens: usage.output_tokens };
  return { inputTokens: attempts.reduce((n, a) => n + side(a), 0), outputTokens: attempts.reduce((n, a) => n + a.output_tokens, 0) };
}

const textOf = (content: readonly Anthropic.Beta.BetaContentBlock[]) => content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();

async function answer(client: Anthropic, request: AssistantRequest): Promise<AssistantReply> {
  const earlier: Anthropic.Beta.BetaMessageParam[] = request.history.map((t) => ({ role: t.role, content: t.text }));
  try {
    const res = await client.beta.messages.create({
      ...SHARED, betas: [...SHARED.betas], system: request.system,
      messages: [...earlier, { role: "user", content: [{ type: "text", text: request.facts }, { type: "text", text: request.question }] }],
    });
    // A refusal's content is empty or partial: it is never an answer.
    const outcome = res.stop_reason === "refusal" ? "DECLINED" : res.stop_reason === "max_tokens" ? "CUT_SHORT" : "ANSWERED";
    return { text: outcome === "DECLINED" ? "" : textOf(res.content), model: res.model, outcome, ...tokensOf(res.usage) };
  } catch (e) {
    throw failure(e);
  }
}

async function carryOut(request: SuggestRequest, call: Anthropic.Beta.BetaToolUseBlock, made: string[]): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
  // Only a read we offered, by its exact name. Anything else the model names does not exist.
  if (!request.reads.some((r) => r.name === call.name)) return { type: "tool_result", tool_use_id: call.id, content: "No such read. Use one of the reads you were given.", is_error: true };
  try {
    const result = await request.read(call.name, call.input);
    made.push(call.name);
    return { type: "tool_result", tool_use_id: call.id, content: result.text, ...(result.failed ? { is_error: true } : {}) };
  } catch {
    return { type: "tool_result", tool_use_id: call.id, content: "The read failed on our side. Answer from what you have.", is_error: true };
  }
}

/** At most this many reads in one suggestion, over all its turns: get_exception, the other three, and a few more orders. */
const MAX_READS = 8;

/** Answers every call of a turn, as the API asks, but carries out only the first few of the run and none twice: each
 *  result is paid for again as input, and a model led astray could ask for hundreds. */
async function answerCalls(request: SuggestRequest, calls: readonly Anthropic.Beta.BetaToolUseBlock[], asked: Set<string>, made: string[]): Promise<Anthropic.Beta.BetaToolResultBlockParam[]> {
  const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
  for (const call of calls) {
    const same = `${call.name} ${JSON.stringify(call.input)}`;
    const refusal = asked.has(same) ? "You already have this read's result." : asked.size >= MAX_READS ? "No more reads. Answer from what you have." : null;
    if (!refusal) asked.add(same);
    results.push(refusal ? { type: "tool_result", tool_use_id: call.id, content: refusal, is_error: true } : await carryOut(request, call, made));
  }
  return results;
}

async function suggest(client: Anthropic, request: SuggestRequest): Promise<SuggestReply> {
  const tools: Anthropic.Beta.BetaTool[] = request.reads.map((r) => ({ name: r.name, description: r.description, input_schema: { ...r.inputSchema, required: [...r.inputSchema.required] } }));
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: request.task }];
  const spent = { inputTokens: 0, outputTokens: 0 };
  const made: string[] = [];
  const asked = new Set<string>();
  let model: string = MODEL;
  for (let n = 0; n < request.maxRequests; n++) {
    let res: Anthropic.Beta.BetaMessage;
    try {
      // No retry by the client: after a timeout or a 5xx nobody knows whether the request was carried out and billed.
      res = await client.beta.messages.create({ ...SHARED, betas: [...SHARED.betas], system: request.system, tools, messages }, { maxRetries: 0, timeout: SUGGEST_TIMEOUT_MS });
    } catch (e) {
      throw failure(e, spent);
    }
    const cost = tokensOf(res.usage);
    spent.inputTokens += cost.inputTokens;
    spent.outputTokens += cost.outputTokens;
    model = res.model;
    const done = (outcome: SuggestReply["outcome"], text: string): SuggestReply => ({ text, model, outcome, ...spent, readsMade: made });
    // Checked before anything in `content` is read or run: a declined or cut-off turn can hold half a call.
    if (res.stop_reason === "refusal") return done("DECLINED", "");
    if (res.stop_reason === "end_turn") return done("ANSWERED", textOf(res.content));
    if (res.stop_reason !== "tool_use") return done("CUT_SHORT", "");
    const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    // The turn goes back unchanged (thinking and fallback blocks included), then one result per call, in one message.
    messages.push({ role: "assistant", content: res.content });
    messages.push({ role: "user", content: await answerCalls(request, calls, asked, made) });
  }
  return { text: "", model, outcome: "TOO_MANY_READS", ...spent, readsMade: made };
}

export function claudeAssistant(config: ClaudeAssistantConfig): OpsAssistant & OpsSuggester {
  const client = new Anthropic({ apiKey: config.apiKey, timeout: 60_000, maxRetries: 1, ...(config.baseUrl ? { baseURL: config.baseUrl } : {}) });
  return { kind: "model", model: MODEL, answer: (request) => answer(client, request), suggest: (request) => suggest(client, request) };
}
