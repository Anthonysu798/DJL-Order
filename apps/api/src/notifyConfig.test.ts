import { describe, expect, it } from "vitest";
import { loadApiNotifyEnv } from "./notifyConfig.ts";

const pm = { POSTMARK_SERVER_TOKEN: "test-token", POSTMARK_FROM: "DJL Order <no-reply@maple.test>" };

describe("API code senders (SEC-014)", () => {
  it("needs a real email provider outside local development", () => {
    expect(() => loadApiNotifyEnv({}, false)).toThrow(/POSTMARK_SERVER_TOKEN/);
    expect(loadApiNotifyEnv(pm, false)).toEqual({ postmark: { serverToken: "test-token", from: pm.POSTMARK_FROM, messageStream: "outbound" }, twilio: null });
  });
  it("runs without providers in local development", () => {
    expect(loadApiNotifyEnv({}, true)).toEqual({ postmark: null, twilio: null });
  });
  it("refuses a half-configured provider", () => {
    expect(() => loadApiNotifyEnv({ POSTMARK_FROM: "a@b.test" }, true)).toThrow(/partly/);
    expect(() => loadApiNotifyEnv({ ...pm, TWILIO_API_KEY_SECRET: "0123456789abcdef" }, true)).toThrow(/partly/); // gitleaks:allow (made-up test value)
  });
});
