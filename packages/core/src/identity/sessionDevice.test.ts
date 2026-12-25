// SEC-013: the browser name a session remembers is untrusted text from a header.
import { describe, expect, it } from "vitest";
import { cleanIp, cleanUserAgent, USER_AGENT_MAX } from "./sessionDevice.ts";

describe("SEC-013 cleanUserAgent", () => {
  it("keeps an ordinary browser name as it is", () => {
    const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
    expect(cleanUserAgent(ua)).toBe(ua);
  });

  it("removes control characters, bidi overrides, zero-width and tag characters", () => {
    expect(cleanUserAgent("Fire\u0000fox\r\n\u001b[31m \u202Eevil\u200B\u{E0041}\u007f")).toBe("Firefox[31m evil");
  });

  it("cuts to 300 code points without splitting one", () => {
    const cut = cleanUserAgent(`${"a".repeat(USER_AGENT_MAX - 1)}😀😀`);
    expect(Array.from(cut ?? "")).toHaveLength(USER_AGENT_MAX);
    expect(cut?.endsWith("😀")).toBe(true);
  });

  it("answers null for nothing, blanks and text that was only unprintable", () => {
    for (const raw of [null, undefined, "", "   ", "\u0000\u200B\r\n"]) expect(cleanUserAgent(raw)).toBeNull();
  });

  it("stores an address only when it is one, without an IPv6 zone", () => {
    expect(cleanIp("203.0.113.9")).toBe("203.0.113.9");
    expect(cleanIp("fe80::1%en0")).toBe("fe80::1");
    for (const raw of [null, undefined, "", "unknown", "203.0.113.9, 10.0.0.1", "'; DROP TABLE web_sessions; --"]) expect(cleanIp(raw)).toBeNull();
  });
});
