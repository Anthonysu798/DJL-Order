// Scheduled suggestions (09 §9) against a local stub of POST /v1/messages: no network, no key that works anywhere.
// What is checked: the model is offered only the reads it was given, a call runs only when the turn stopped for it,
// every request is counted, and a failed request is never sent again by the client.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { AssistantError, claudeAssistant, practiceAssistant, type AssistantReadTool, type SuggestRequest } from "./index.ts";

let server: Server | null = null;
afterEach(async () => { await new Promise((done) => (server ? server.close(done) : done(null))); server = null; });

interface Reply { readonly status?: number; readonly body: unknown }
/** Answers each request with the next reply; the last one repeats. */
async function stub(replies: readonly Reply[]): Promise<{ url: string; seen: Record<string, unknown>[] }> {
  const seen: Record<string, unknown>[] = [];
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c: Buffer) => { raw += c.toString(); });
    req.on("end", () => {
      const reply = replies[Math.min(seen.length, replies.length - 1)];
      seen.push(JSON.parse(raw) as Record<string, unknown>);
      res.writeHead(reply?.status ?? 200, { "content-type": "application/json" }).end(JSON.stringify(reply?.body));
    });
  });
  await new Promise<void>((done) => server?.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}
const message = (over: Record<string, unknown>): Record<string, unknown> => ({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 }, ...over });
const call = (id: string, name: string, input: unknown = {}) => ({ type: "tool_use", id, name, input });
const thinking = { type: "thinking", thinking: "", signature: "sig" };
const answered = message({ stop_reason: "end_turn", content: [{ type: "text", text: "Look the payment up again.\nStep: requery_payment" }] });

const none = { type: "object", properties: {}, required: [], additionalProperties: false } as const;
const READS: AssistantReadTool[] = [
  { name: "get_exception", description: "The item.", inputSchema: none },
  { name: "get_order", description: "One order.", inputSchema: { type: "object", properties: { order_id: { type: "string" } }, required: ["order_id"], additionalProperties: false } },
];
function request(over: Partial<SuggestRequest> = {}): SuggestRequest & { readonly ran: { name: string; input: unknown }[] } {
  const ran: { name: string; input: unknown }[] = [];
  return { system: "Fixed instructions", task: "Write the suggestion for exception 0190.", reads: READS, maxRequests: 3, ran,
    read: (name, input) => { ran.push({ name, input }); return Promise.resolve({ text: `{"read":"${name}"}` }); }, ...over };
}
const model = (url: string) => claudeAssistant({ apiKey: "test-key-not-real-000000", baseUrl: url });

describe("claudeAssistant.suggest (09 §9)", () => {
  it("offers the reads, carries the calls out, sends every result back in one message and adds up the usage", async () => {
    const first = message({ stop_reason: "tool_use", content: [thinking, call("toolu_1", "get_exception"), call("toolu_2", "get_order", { order_id: "o1" })] });
    const { url, seen } = await stub([{ body: first }, { body: answered }]);
    const req = request();
    const reply = await model(url).suggest(req);
    expect(reply).toEqual({ text: "Look the payment up again.\nStep: requery_payment", model: "claude-opus-5-6", outcome: "ANSWERED", inputTokens: 200, outputTokens: 40, readsMade: ["get_exception", "get_order"] });
    expect(req.ran).toEqual([{ name: "get_exception", input: {} }, { name: "get_order", input: { order_id: "o1" } }]);
    expect(seen).toHaveLength(2);
    // Auto tool choice (a forced one is rejected by this model), the same tools on every request, nothing but our reads.
    for (const body of seen) {
      expect(body.tool_choice).toBeUndefined();
      expect((body.tools as { name: string }[]).map((x) => x.name)).toEqual(["get_exception", "get_order"]);
      expect(body).toMatchObject({ model: "claude-opus-5-6", system: "Fixed instructions", fallbacks: "default", output_config: { effort: "medium" } });
    }
    expect(seen[0]?.messages).toEqual([{ role: "user", content: "Write the suggestion for exception 0190." }]);
    // The assistant's turn goes back unchanged, thinking block included; then the results, in one user message.
    expect(seen[1]?.messages).toEqual([
      { role: "user", content: "Write the suggestion for exception 0190." },
      { role: "assistant", content: first.content },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "{\"read\":\"get_exception\"}" }, { type: "tool_result", tool_use_id: "toolu_2", content: "{\"read\":\"get_order\"}" }] },
    ]);
  });

  it("a tool we never offered is not run: the model is told it does not exist", async () => {
    const first = message({ stop_reason: "tool_use", content: [call("toolu_1", "refund_order", { order_id: "o1", amount_cents: 5000 }), call("toolu_2", "get_exception")] });
    const { url, seen } = await stub([{ body: first }, { body: answered }]);
    const req = request();
    const reply = await model(url).suggest(req);
    expect(req.ran).toEqual([{ name: "get_exception", input: {} }]);
    expect(reply.readsMade).toEqual(["get_exception"]);
    const results = (seen[1]?.messages as { content: { tool_use_id: string; is_error?: boolean }[] }[])[2]?.content ?? [];
    expect(results[0]).toMatchObject({ tool_use_id: "toolu_1", is_error: true });
    expect(results[1]?.is_error).toBeUndefined();
  });

  it("a read that fails or throws goes back as an error result, and the run goes on", async () => {
    const first = message({ stop_reason: "tool_use", content: [call("toolu_1", "get_exception"), call("toolu_2", "get_order", { order_id: 7 })] });
    const { url, seen } = await stub([{ body: first }, { body: answered }]);
    const req = request({ read: (name) => (name === "get_order" ? Promise.resolve({ text: "order_id must be a UUID.", failed: true }) : Promise.reject(new Error("db down"))) });
    expect((await model(url).suggest(req)).outcome).toBe("ANSWERED");
    const results = (seen[1]?.messages as { content: { content: string; is_error?: boolean }[] }[])[2]?.content ?? [];
    expect(results.map((r) => r.is_error)).toEqual([true, true]);
    expect(JSON.stringify(results)).not.toContain("db down");
  });

  it("a declined or cut-off turn runs none of the calls it holds", async () => {
    for (const [stop_reason, outcome] of [["refusal", "DECLINED"], ["max_tokens", "CUT_SHORT"], ["pause_turn", "CUT_SHORT"]] as const) {
      const { url, seen } = await stub([{ body: message({ stop_reason, content: [call("toolu_1", "get_exception")] }) }]);
      const req = request();
      expect(await model(url).suggest(req)).toMatchObject({ outcome, text: "", inputTokens: 100, outputTokens: 20 });
      expect(req.ran).toEqual([]);
      expect(seen).toHaveLength(1);
      await new Promise((done) => server?.close(done)); server = null;
    }
  });

  it("stops after the allowance of requests when the model keeps asking for reads", async () => {
    const { url, seen } = await stub([{ body: message({ stop_reason: "tool_use", content: [call("toolu_1", "get_exception")] }) }]);
    const reply = await model(url).suggest(request({ maxRequests: 2 }));
    expect(reply).toMatchObject({ outcome: "TOO_MANY_READS", text: "", inputTokens: 200, outputTokens: 40 });
    expect(seen).toHaveLength(2);
  });

  it("carries out eight reads at most over the whole run, none of them twice, and still answers every call", async () => {
    const orders = Array.from({ length: 40 }, (_, i) => call(`toolu_o${i}`, "get_order", { order_id: `o${i}` }));
    const first = message({ stop_reason: "tool_use", content: [call("toolu_1", "get_exception"), call("toolu_2", "get_exception"), ...orders] });
    const second = message({ stop_reason: "tool_use", content: [call("toolu_3", "get_order", { order_id: "o99" })] });
    const { url, seen } = await stub([{ body: first }, { body: second }, { body: answered }]);
    const req = request();
    const reply = await model(url).suggest(req);
    expect(req.ran.map((r) => r.name)).toEqual(["get_exception", ...Array.from({ length: 7 }, () => "get_order")]);
    expect(reply).toMatchObject({ outcome: "ANSWERED" });
    const results = (seen[1]?.messages as { content: { is_error?: boolean }[] }[])[2]?.content ?? [];
    expect([results.length, results.filter((r) => r.is_error).length]).toEqual([42, 34]);
  });

  it("counts every attempt of a request that fell back to another model, cached input included", async () => {
    const usage = { input_tokens: 50, output_tokens: 10, iterations: [
      { type: "message", input_tokens: 70, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 30 },
      { type: "fallback_message", input_tokens: 50, output_tokens: 10, cache_creation_input_tokens: 4, cache_read_input_tokens: 0 },
    ] };
    const { url } = await stub([{ body: message({ stop_reason: "end_turn", model: "claude-opus-4-8", usage, content: [{ type: "text", text: "Nothing to add." }] }) }]);
    expect(await model(url).suggest(request())).toMatchObject({ model: "claude-opus-4-8", inputTokens: 154, outputTokens: 15 });
  });

  it("a 5xx is an unknown outcome: sent once, and the error carries what the earlier requests used", async () => {
    const first = message({ stop_reason: "tool_use", content: [call("toolu_1", "get_exception")] });
    const { url, seen } = await stub([{ body: first }, { status: 500, body: { type: "error", error: { type: "api_error", message: "secret detail" } } }]);
    const failed = await model(url).suggest(request()).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(AssistantError);
    expect(failed).toMatchObject({ kind: "UNAVAILABLE", status: 500, inputTokens: 100, outputTokens: 20 });
    expect((failed as Error).message).not.toContain("secret detail");
    expect(seen).toHaveLength(2); // the failed request was not sent a second time
  });

  it("a busy provider is told apart from one that did not answer", async () => {
    const { url, seen } = await stub([{ status: 429, body: { type: "error", error: { type: "rate_limit_error", message: "slow down" } } }]);
    expect(await model(url).suggest(request()).catch((e: unknown) => e)).toMatchObject({ kind: "BUSY", inputTokens: 0, outputTokens: 0 });
    expect(seen).toHaveLength(1);
  });
});

describe("practiceAssistant.suggest", () => {
  it("makes the reads that need no input, names the console's step and calls nobody", async () => {
    const req = request({ read: (name) => Promise.resolve({ text: JSON.stringify({ data: name === "get_exception" ? { console_step: "redispatch" } : {} }) }) });
    const reply = await practiceAssistant().suggest(req);
    expect(reply).toMatchObject({ model: "practice", outcome: "ANSWERED", inputTokens: 0, outputTokens: 0, readsMade: ["get_exception"] });
    expect(reply.text.endsWith("Step: redispatch")).toBe(true);
  });

  it("names no step when the item has none", async () => {
    expect((await practiceAssistant().suggest(request())).text.endsWith("Step: none")).toBe(true);
  });
});
