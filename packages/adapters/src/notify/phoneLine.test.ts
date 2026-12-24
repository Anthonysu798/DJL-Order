import { describe, expect, it, vi } from "vitest";
import { mockPhoneLine, twilioPhoneLine } from "./phoneLine.ts";

const answering = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const lookup = (f: typeof fetch) => twilioPhoneLine({ apiKeySid: "SK1", apiKeySecret: "secret" }, f);

describe("phone line type (M11 §4.4)", () => {
  it.each([["mobile", "MOBILE"], ["nonFixedVoip", "INTERNET"], ["fixedVoip", "INTERNET"], ["landline", "OTHER"], ["unknown", "UNKNOWN"], ["something new", "UNKNOWN"]])("%s → %s", async (type, line) => {
    const f = answering(200, { line_type_intelligence: { type } });
    expect(await lookup(f).lineOf("+14165550123")).toBe(line);
    expect(f).toHaveBeenCalledWith("https://lookups.twilio.com/v2/PhoneNumbers/%2B14165550123?Fields=line_type_intelligence", expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Basic ${btoa("SK1:secret")}` }) }));
  });
  it("no approval for Canada, no answer, a strange answer or no number: unknown, never an error", async () => {
    expect(await lookup(answering(403, { code: 60601 })).lineOf("+14165550123")).toBe("UNKNOWN");
    expect(await lookup(answering(200, { line_type_intelligence: null })).lineOf("+14165550123")).toBe("UNKNOWN");
    expect(await lookup(vi.fn(async () => { throw new Error("timeout"); }) as unknown as typeof fetch).lineOf("+14165550123")).toBe("UNKNOWN");
    expect(await lookup(answering(200, {})).lineOf("416")).toBe("UNKNOWN");
  });
  it("the practice lookup knows one of each", async () => {
    expect(await Promise.all(["+14165550123", "+14165550199", "+14169671111"].map((n) => mockPhoneLine().lineOf(n)))).toEqual(["MOBILE", "INTERNET", "UNKNOWN"]);
  });
});
