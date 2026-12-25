// The Claude adapter against a local stub of POST /v1/messages (no network, no key that works anywhere).
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { AssistantError, claudeAssistant, practiceAssistant } from "./index.ts";

let server: Server | null = null;
afterEach(async () => { await new Promise((done) => (server ? server.close(done) : done(null))); server = null; });

interface Seen { body: Record<string, unknown>; headers: Record<string, unknown> }
async function stub(status: number, reply: unknown): Promise<{ url: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c: Buffer) => { raw += c.toString(); });
    req.on("end", () => {
      seen.push({ body: JSON.parse(raw) as Record<string, unknown>, headers: req.headers });
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((done) => server?.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}
const message = (over: Record<string, unknown>) => ({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", stop_sequence: null, usage: { input_tokens: 120, output_tokens: 30 }, ...over });
const ask = { system: "Fixed instructions", facts: "{\"live\":{}}", history: [{ role: "user" as const, text: "Earlier" }, { role: "assistant" as const, text: "Reply" }], question: "How many orders?" };

describe("claudeAssistant (09 §9a)", () => {
  it("sends one request with no tools, the figures as their own block, and returns the text and the usage", async () => {
    const { url, seen } = await stub(200, message({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: " Three orders. " }] }));
    const reply = await claudeAssistant({ apiKey: "test-key-not-real-000000", baseUrl: url }).answer(ask);
    expect(reply).toEqual({ text: "Three orders.", model: "claude-opus-5-6", outcome: "ANSWERED", inputTokens: 120, outputTokens: 30 });
    expect(seen).toHaveLength(1);
    const body = seen[0]?.body ?? {};
    expect(body.tools).toBeUndefined();
    expect(body).toMatchObject({ model: "claude-opus-5-6", system: "Fixed instructions", fallbacks: "default", output_config: { effort: "medium" } });
    expect(body.messages).toEqual([
      { role: "user", content: "Earlier" }, { role: "assistant", content: "Reply" },
      { role: "user", content: [{ type: "text", text: "{\"live\":{}}" }, { type: "text", text: "How many orders?" }] },
    ]);
    expect(String(seen[0]?.headers["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
  });

  it("says when the model declined or ran out of room", async () => {
    const declined = await stub(200, message({ stop_reason: "refusal", content: [] }));
    expect((await claudeAssistant({ apiKey: "test-key-not-real-000000", baseUrl: declined.url }).answer(ask)).outcome).toBe("DECLINED");
    await new Promise((done) => server?.close(done)); server = null;
    const cut = await stub(200, message({ stop_reason: "max_tokens", content: [{ type: "text", text: "Half" }] }));
    expect(await claudeAssistant({ apiKey: "test-key-not-real-000000", baseUrl: cut.url }).answer(ask)).toMatchObject({ outcome: "CUT_SHORT", text: "Half" });
  });

  it("turns provider errors into kinds, without the provider's words", async () => {
    const bad = await stub(400, { type: "error", error: { type: "invalid_request_error", message: "secret detail" } });
    const failed = await claudeAssistant({ apiKey: "test-key-not-real-000000", baseUrl: bad.url }).answer(ask).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(AssistantError);
    expect(failed).toMatchObject({ kind: "REJECTED", status: 400 });
    expect((failed as Error).message).not.toContain("secret detail");
  });
});

describe("practiceAssistant", () => {
  it("answers from the figures and calls nobody", async () => {
    const reply = await practiceAssistant().answer({ ...ask, facts: JSON.stringify({ live: { stages: { PLACED: 2, READY: 1 }, exceptions: [{}], switches_off: [], stores: [{}, {}] } }) });
    expect(reply.model).toBe("practice");
    expect(reply.text).toContain("Orders under way: 3");
    expect(reply.text).toContain("Restaurants on the board: 2");
  });
});
