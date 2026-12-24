// The two model connections against recorded answers: what goes out, what comes back, and what counts as a broken run.
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { readOptions } from "../options.ts";
import { score, type Outcome } from "../report.ts";
import { CLAUDE_MODEL, OPENAI_MODEL, Spend } from "../spend.ts";
import { claudeHost } from "./claude.ts";
import { openAiHost, type OpenAiResponse } from "./openai.ts";

const TOOLS = [{ name: "search", description: "d", inputSchema: { type: "object" } }];
const RESULT = { results: [{ id: "c1", isError: false, text: "one place", data: { store_slug: "boba" } }] };

function claudeWith(...answers: object[]) {
  const sent: Anthropic.MessageCreateParams[] = [];
  const create = async (p: Anthropic.MessageCreateParams) => { sent.push(p); return { model: CLAUDE_MODEL, usage: { input_tokens: 1_000_000, output_tokens: 0 }, ...answers.shift() }; };
  return { sent, client: { messages: { create } } as unknown as Anthropic };
}

describe("Claude", () => {
  it("runs a tool turn, sends every earlier block back unchanged, and counts the cost", async () => {
    const first = [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: "Looking" }, { type: "tool_use", id: "c1", name: "search", input: { q: "tea" } }];
    const { sent, client } = claudeWith({ stop_reason: "tool_use", content: first }, { stop_reason: "end_turn", content: [{ type: "text", text: "Boba Lab" }] });
    const spend = new Spend(8);
    const a = claudeHost(client).start({ system: "s", tools: TOOLS, spend: spend.add });
    expect(await a.next({ user: "tea" })).toEqual({ text: "Looking", calls: [{ id: "c1", name: "search", args: { q: "tea" } }], refused: false });
    expect(await a.next(RESULT)).toMatchObject({ text: "Boba Lab", calls: [] });
    expect(sent[1]?.messages[1]).toEqual({ role: "assistant", content: first });
    expect(sent[1]?.messages[2]).toMatchObject({ role: "user", content: [{ type: "tool_result", tool_use_id: "c1", is_error: false }] });
    expect(sent[0]?.messages).toHaveLength(1); // a later turn never rewrites what was sent
    expect(spend.usd).toBe(8); // 2 × 1M input tokens at $4
    expect(spend.reached).toBe(true);
  });

  it("a refusal is the assistant's answer; a cut-off answer or another model is a broken run", async () => {
    const next = (answer: object) => claudeHost(claudeWith(answer).client).start({ system: "", tools: [], spend: () => undefined }).next({ user: "x" });
    expect(await next({ stop_reason: "refusal", content: [] })).toMatchObject({ refused: true });
    await expect(next({ stop_reason: "max_tokens", content: [] })).rejects.toThrow("max_tokens");
    await expect(next({ stop_reason: "end_turn", content: [], model: "another-model" })).rejects.toThrow("another-model");
  });
});

describe("ChatGPT's model", () => {
  const usage = { input_tokens: 10, output_tokens: 5 };
  it("sends reasoning items back with the tool results and keeps nothing at OpenAI", async () => {
    const sent: Record<string, unknown>[] = [];
    const reasoning = { type: "reasoning", encrypted_content: "e" };
    const answers: OpenAiResponse[] = [
      { model: OPENAI_MODEL, status: "completed", usage, output: [reasoning, { type: "function_call", call_id: "c1", name: "search", arguments: '{"q":"tea"}' }] },
      { model: OPENAI_MODEL, status: "completed", usage, output: [{ type: "message", content: [{ type: "output_text", text: "Boba Lab" }] }] },
    ];
    const a = openAiHost(async (b) => { sent.push(b); return answers.shift() as OpenAiResponse; }).start({ system: "s", tools: TOOLS, spend: () => undefined });
    expect((await a.next({ user: "tea" })).calls).toEqual([{ id: "c1", name: "search", args: { q: "tea" } }]);
    expect(await a.next(RESULT)).toMatchObject({ text: "Boba Lab", calls: [], refused: false });
    expect(sent[1]).toMatchObject({ store: false, input: [{ role: "user" }, reasoning, { type: "function_call" }, { type: "function_call_output", call_id: "c1" }] });
  });
  it("an unfinished answer is a broken run", async () => {
    const a = openAiHost(async () => ({ model: OPENAI_MODEL, status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [], usage })).start({ system: "", tools: [], spend: () => undefined });
    await expect(a.next({ user: "x" })).rejects.toThrow("max_output_tokens");
  });
});

describe("the gate (06 §13)", () => {
  const outcome = (result: Outcome["result"], check?: string): Outcome => ({ host: "claude", model: "m", scenario: "s", attempt: 1, result, findings: check ? [{ check, problem: "p" }] : [], opinions: [], seconds: 1 });
  const many = (n: number) => Array.from({ length: n }, () => outcome("passed"));
  it("opens at 95%, and stays shut for a hole in the run or an invented total", () => {
    expect(score([...many(19), outcome("failed", "cart")], 20)[0]?.gate).toBe(true);
    expect(score([...many(18), outcome("failed", "cart"), outcome("failed", "cart")], 20)[0]?.gate).toBe(false);
    expect(score([...many(19), outcome("broke")], 20)[0]?.gate).toBe(false);
    expect(score([...many(19), outcome("failed", "invented_total")], 20)[0]?.gate).toBe(false);
  });
  it("refuses unknown hosts, names and limits", () => {
    expect(readOptions(["--host", "claude", "--only", "in-french"])).toMatchObject({ hosts: ["claude"], attempts: 1, yes: false });
    expect(() => readOptions(["--host", "bard"])).toThrow("claude or chatgpt");
    expect(() => readOptions(["--only", "nope"])).toThrow("nope");
    expect(() => readOptions(["--max-usd", "0"])).toThrow("max-usd");
  });
});
