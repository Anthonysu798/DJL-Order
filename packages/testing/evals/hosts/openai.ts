// ChatGPT's model through the Responses API. Docs: developers.openai.com/api/docs/guides/function-calling and
// /guides/reasoning (stateless: every output item, reasoning included, goes back with the tool results).
import { OPENAI_MODEL } from "../spend.ts";
import { HarnessError, type Assistant, type Host, type StepInput } from "../types.ts";

interface OutputItem {
  readonly type: string; readonly call_id?: string; readonly name?: string; readonly arguments?: string;
  readonly content?: ReadonlyArray<{ readonly type: string; readonly text?: string }>;
}
export interface OpenAiResponse {
  readonly model: string; readonly status: string; readonly incomplete_details?: { readonly reason?: string } | null;
  readonly output: readonly OutputItem[];
  readonly usage: { readonly input_tokens: number; readonly input_tokens_details?: { readonly cached_tokens?: number }; readonly output_tokens: number };
}
export type Send = (body: Record<string, unknown>) => Promise<OpenAiResponse>;

const RETRY = new Set([429, 500, 502, 503, 504]);
const TRIES = 5;

export function openAiSend(key: string): Send {
  return async (body) => {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch("https://api.openai.com/v1/responses", {
        method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) return (await res.json()) as OpenAiResponse;
      await res.body?.cancel(); // the body can repeat the request: only the status is reported
      if (!RETRY.has(res.status) || attempt === TRIES) throw new HarnessError(`OpenAI answered ${res.status}`);
      await new Promise((r) => setTimeout(r, 1_000 * 2 ** attempt));
    }
  };
}

const toItems = (input: StepInput): object[] => ("user" in input
  ? [{ role: "user", content: input.user }]
  : input.results.map((r) => ({ type: "function_call_output", call_id: r.id, output: `${r.text}\n${JSON.stringify(r.data)}` })));

function parseArgs(raw: string | undefined): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* reported below */ }
  throw new HarnessError("tool arguments were not a JSON object");
}

export function openAiHost(send: Send): Host {
  return {
    name: "chatgpt", model: OPENAI_MODEL,
    start: ({ system, tools, spend }): Assistant => {
      const input: object[] = [];
      return {
        async next(step) {
          input.push(...toItems(step));
          const r = await send({
            model: OPENAI_MODEL, instructions: system, input: [...input], store: false, max_output_tokens: 25_000, reasoning: { effort: "medium" },
            tools: tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.inputSchema, strict: false })),
          });
          const cached = r.usage.input_tokens_details?.cached_tokens ?? 0;
          spend(OPENAI_MODEL, { input: r.usage.input_tokens - cached, cachedInput: cached, cacheWrite: 0, output: r.usage.output_tokens });
          if (!r.model.startsWith(OPENAI_MODEL)) throw new HarnessError(`answered by ${r.model}, not ${OPENAI_MODEL}`);
          if (r.status !== "completed") throw new HarnessError(`stopped by ${r.incomplete_details?.reason ?? r.status}`);
          input.push(...r.output);
          const parts = r.output.flatMap((o) => (o.type === "message" ? (o.content ?? []) : []));
          const text = parts.flatMap((c) => (c.type === "output_text" && c.text ? [c.text] : [])).join("\n");
          const calls = r.output.flatMap((o) => (o.type === "function_call" ? [{ id: o.call_id ?? "", name: o.name ?? "", args: parseArgs(o.arguments) }] : []));
          return { text, calls, refused: calls.length === 0 && parts.some((c) => c.type === "refusal") };
        },
      };
    },
  };
}
