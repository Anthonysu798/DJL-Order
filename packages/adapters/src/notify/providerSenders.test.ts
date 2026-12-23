import { describe, expect, it, vi } from "vitest";
import { NotifyProviderError } from "./notifyError.ts";
import { postmarkNotifier } from "./postmarkSender.ts";
import { twilioNotifier } from "./twilioSender.ts";

const msg = (channel: "EMAIL" | "SMS", to: string) => ({ channel, to, subject: "Ready", body: "Order A12 is ready", idempotencyKey: "notify:ord_1:EMAIL" });
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("postmarkNotifier", () => {
  const cfg = { serverToken: "POSTMARK_API_TEST", from: "DJL Order <orders@maple.test>", messageStream: "outbound" };
  it("sends text-only with tracking off and returns MessageID", async () => {
    const f = reply(200, { MessageID: "pm-1", ErrorCode: 0, Message: "OK" });
    expect(await postmarkNotifier(cfg, f).send(msg("EMAIL", "a@b.test"))).toEqual({ providerMessageId: "pm-1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.postmarkapp.com/email");
    expect((init.headers as Record<string, string>)["X-Postmark-Server-Token"]).toBe("POSTMARK_API_TEST");
    expect(JSON.parse(String(init.body))).toMatchObject({ To: "a@b.test", TextBody: "Order A12 is ready", TrackOpens: false, TrackLinks: "None", MessageStream: "outbound" });
    expect(JSON.parse(String(init.body))).not.toHaveProperty("HtmlBody");
  });
  it.each([[422, 406, "REJECTED"], [422, 300, "REJECTED"], [422, 405, "TRANSIENT"], [422, 412, "TRANSIENT"], [429, null, "TRANSIENT"], [401, 10, "TRANSIENT"], [503, 100, "TRANSIENT"], [500, 101, "UNKNOWN"]])(
    "HTTP %i → %s", async (status, code, kind) => {
      const err = await postmarkNotifier(cfg, reply(status, code === null ? {} : { ErrorCode: code, Message: "secret detail a@b.test" })).send(msg("EMAIL", "a@b.test")).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(NotifyProviderError);
      expect((err as NotifyProviderError).kind).toBe(kind);
      expect((err as Error).message).not.toContain("a@b.test"); // never echoes provider text or the address
    });
  it("a timeout is UNKNOWN", async () => {
    const f = vi.fn(async () => { throw new DOMException("timed out", "TimeoutError"); });
    expect(await postmarkNotifier(cfg, f).send(msg("EMAIL", "a@b.test")).catch((e: NotifyProviderError) => e.kind)).toBe("UNKNOWN");
  });
});

describe("twilioNotifier", () => {
  const cfg = { accountSid: "AC123", apiKeySid: "SK123", apiKeySecret: "shh", messagingServiceSid: "MG123" };
  it("posts form data through the messaging service with API-key basic auth", async () => {
    const f = reply(201, { sid: "SM1", status: "queued" });
    expect(await twilioNotifier(cfg, f).send(msg("SMS", "+14165550100"))).toEqual({ providerMessageId: "SM1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("SK123:shh").toString("base64")}`);
    const form = new URLSearchParams(String(init.body));
    expect([form.get("To"), form.get("MessagingServiceSid"), form.get("Body"), form.has("ShortenUrls")]).toEqual(["+14165550100", "MG123", "Order A12 is ready", false]);
  });
  it("refuses non-E.164 numbers without calling Twilio, and classifies errors", async () => {
    const f = reply(201, { sid: "SM1" });
    expect(await twilioNotifier(cfg, f).send(msg("SMS", "416-555-0100")).catch((e: NotifyProviderError) => e.kind)).toBe("REJECTED");
    expect(f).not.toHaveBeenCalled();
    expect(await twilioNotifier(cfg, reply(400, { code: 21610 })).send(msg("SMS", "+14165550100")).catch((e: NotifyProviderError) => e.providerCode)).toBe("21610");
    expect(await twilioNotifier(cfg, reply(400, { code: 21610 })).send(msg("SMS", "+14165550100")).catch((e: NotifyProviderError) => e.kind)).toBe("REJECTED");
    expect(await twilioNotifier(cfg, reply(400, { code: 21606 })).send(msg("SMS", "+14165550100")).catch((e: NotifyProviderError) => e.kind)).toBe("TRANSIENT"); // our sender setup
    const long = reply(201, { sid: "SM1" });
    expect(await twilioNotifier(cfg, long).send({ ...msg("SMS", "+14165550100"), body: "x".repeat(1601) }).catch((e: NotifyProviderError) => e.providerCode)).toBe("body_too_long");
    expect(long).not.toHaveBeenCalled();
    expect(await twilioNotifier(cfg, reply(429, {})).send(msg("SMS", "+14165550100")).catch((e: NotifyProviderError) => e.kind)).toBe("TRANSIENT");
    expect(await twilioNotifier(cfg, reply(502, {})).send(msg("SMS", "+14165550100")).catch((e: NotifyProviderError) => e.kind)).toBe("UNKNOWN");
  });
});
