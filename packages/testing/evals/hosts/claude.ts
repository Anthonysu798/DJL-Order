// Claude through the Messages API with our own tool loop. Docs: platform.claude.com/docs/en/api/messages/create,
// platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls.
// No `fallbacks`: another model answering would make the score mean nothing, so a refusal stays a refusal.
import type Anthropic from "@anthropic-ai/sdk";
import { CLAUDE_MODEL } from "../spend.ts";
import { HarnessError, type Assistant, type Host, type StepInput, type Usage } from "../types.ts";

export const usageOf = (u: Anthropic.Usage): Usage => ({
  input: u.input_tokens, cachedInput: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0, output: u.output_tokens,
});

/** Anything but a finished answer is the run's problem, not the assistant's. */
export function assertAnswered(m: Anthropic.Message, stops: readonly string[]): void {
  if (m.model !== CLAUDE_MODEL) throw new HarnessError(`answered by ${m.model}, not ${CLAUDE_MODEL}`);
  if (!stops.includes(String(m.stop_reason))) throw new HarnessError(`stopped by ${String(m.stop_reason)}`);
}

export const textOf = (m: Anthropic.Message): string => m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");

function toParam(input: StepInput): Anthropic.MessageParam {
  if ("user" in input) return { role: "user", content: input.user };
  return { role: "user", content: input.results.map((r) => ({
    type: "tool_result" as const, tool_use_id: r.id, is_error: r.isError, content: `${r.text}\n${JSON.stringify(r.data)}`,
  })) };
}

export function claudeHost(client: Anthropic): Host {
  return {
    name: "claude", model: CLAUDE_MODEL,
    start: ({ system, tools, spend }): Assistant => {
      const messages: Anthropic.MessageParam[] = [];
      return {
        async next(input) {
          messages.push(toParam(input));
          const answer = await client.messages.create({
            model: CLAUDE_MODEL, max_tokens: 16_000, system, messages: [...messages],
            tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Tool.InputSchema })),
            output_config: { effort: "medium" }, cache_control: { type: "ephemeral" },
          });
          spend(CLAUDE_MODEL, usageOf(answer.usage));
          assertAnswered(answer, ["end_turn", "tool_use", "refusal"]);
          messages.push({ role: "assistant", content: answer.content }); // thinking blocks go back unchanged
          const calls = answer.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: (b.input ?? {}) as Record<string, unknown> }] : []));
          return { text: textOf(answer), calls: answer.stop_reason === "tool_use" ? calls : [], refused: answer.stop_reason === "refusal" };
        },
      };
    },
  };
}
