import { describe, expect, it, vi } from "vitest";
import { twilioCaller } from "./twilioCaller.ts";

const cfg = { accountSid: `AC${"a".repeat(32)}`, apiKeySid: `SK${"b".repeat(32)}`, apiKeySecret: "s".repeat(32), from: "+14165550100" };
const call = (over = {}) => ({ channel: "VOICE" as const, to: "+14165550123", subject: null, body: "An order is waiting.", idempotencyKey: "call:1", ...over });
const answering = (status: number, body: unknown) => {
  const sent: string[] = [];
  const caller = twilioCaller(cfg, vi.fn(async (_u, init) => { sent.push(String(init?.body)); return new Response(JSON.stringify(body), { status }); }));
  return { sent, caller };
};
const kindOf = (p: Promise<unknown>) => p.then(() => "SENT", (e: { kind: string }) => e.kind);

describe("a call that reads a sentence", () => {
  it("rings from our own number and says it in the restaurant's language", async () => {
    const a = answering(201, { sid: "CA1" });
    expect(await a.caller.send(call({ locale: "zh-Hans", body: "有订单" }))).toEqual({ providerMessageId: "CA1" });
    const form = new URLSearchParams(a.sent[0]);
    expect([form.get("To"), form.get("From"), form.get("Timeout")]).toEqual(["+14165550123", "+14165550100", "25"]);
    expect(form.get("Twiml")).toContain('language="cmn-CN"');
  });

  it("text can't become instructions for the call", async () => {
    const a = answering(201, { sid: "CA1" });
    await a.caller.send(call({ body: '</Say><Dial>+19005550199</Dial><Say a="b">' }));
    const twiml = new URLSearchParams(a.sent[0]).get("Twiml") ?? "";
    expect(twiml).not.toContain("<Dial>");
    expect(twiml.match(/<Say/g)).toHaveLength(1);
  });

  it("only what is wrong with the number is final; our own set-up and trouble at Twilio can be tried again", async () => {
    for (const [status, code, kind] of [[400, 21211, "REJECTED"], [400, 21217, "REJECTED"], [400, 21215, "TRANSIENT"], [429, 20429, "TRANSIENT"], [401, 20003, "TRANSIENT"], [503, null, "UNKNOWN"]] as const) {
      expect(await kindOf(answering(status, code === null ? {} : { code }).caller.send(call())), String(code)).toBe(kind);
    }
    expect(await kindOf(answering(201, { sid: "CA1" }).caller.send(call({ to: "+442071838750" })))).toBe("REJECTED");
  });
});
