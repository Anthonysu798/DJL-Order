// The assistant on the Claude API: one Messages request per question, no tools. The figures travel in the user turn
// as a separate block, after the fixed instructions. Docs: https://platform.claude.com/docs/en/api/messages and
// https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback
import Anthropic from "@anthropic-ai/sdk";
import { AssistantError, type AssistantReply, type AssistantRequest, type OpsAssistant } from "./types.ts";

export interface ClaudeAssistantConfig {
  readonly apiKey: string;
  /** Tests point this at a local stub. */
  readonly baseUrl?: string;
}

const MODEL = "claude-opus-5-6";
// Thinking counts toward this; answers are a few paragraphs.
const MAX_TOKENS = 8000;

function failure(e: unknown): AssistantError {
  if (e instanceof Anthropic.RateLimitError) return new AssistantError("BUSY", 429);
  if (e instanceof Anthropic.BadRequestError) return new AssistantError("REJECTED", 400);
  if (e instanceof Anthropic.APIConnectionError) return new AssistantError("UNAVAILABLE", null);
  if (e instanceof Anthropic.APIError) return new AssistantError("UNAVAILABLE", typeof e.status === "number" ? e.status : null);
  return new AssistantError("UNAVAILABLE", null);
}

export function claudeAssistant(config: ClaudeAssistantConfig): OpsAssistant {
  const client = new Anthropic({ apiKey: config.apiKey, timeout: 60_000, maxRetries: 1, ...(config.baseUrl ? { baseURL: config.baseUrl } : {}) });
  return {
    kind: "model",
    async answer(request: AssistantRequest): Promise<AssistantReply> {
      const earlier: Anthropic.Beta.BetaMessageParam[] = request.history.map((t) => ({ role: t.role, content: t.text }));
      try {
        const res = await client.beta.messages.create({
          model: MODEL, max_tokens: MAX_TOKENS,
          // A declined request is tried once more on the model the API picks for that kind of refusal.
          betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
          output_config: { effort: "medium" },
          system: request.system,
          messages: [...earlier, { role: "user", content: [{ type: "text", text: request.facts }, { type: "text", text: request.question }] }],
        });
        const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
        const outcome = res.stop_reason === "refusal" ? "DECLINED" : res.stop_reason === "max_tokens" ? "CUT_SHORT" : "ANSWERED";
        return { text, model: res.model, outcome, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
      } catch (e) {
        throw failure(e);
      }
    },
  };
}
