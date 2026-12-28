// Worker env fails closed (M5 security review M3): dev shortcuts (public pepper, mock POS, Mailpit) only on a local DB.
import { describe, expect, it } from "vitest";
import { loadWorkerNotifyEnv } from "./notifyConfig.ts";

const pepper = "ab".repeat(32);
const postmark = { POSTMARK_SERVER_TOKEN: "t", POSTMARK_FROM: "DJL Order <orders@maple.example>" };

const base = { MAPLE_ENV: "staging", AUTH_PEPPER_HEX: pepper, WEB_PUBLIC_ORIGIN: "https://maple.example" };

describe("loadWorkerNotifyEnv", () => {
  it("assumes local only when the database is on this machine", () => {
    expect(loadWorkerNotifyEnv({ DATABASE_URL: "postgres://m:m@localhost:54320/maple" }).devShortcuts).toBe(true);
    expect(() => loadWorkerNotifyEnv({ DATABASE_URL: "postgres://m:m@db.internal:5432/maple" })).toThrow(/MAPLE_ENV/);
    expect(() => loadWorkerNotifyEnv({})).toThrow(/MAPLE_ENV/);
  });
  it("outside local/ci needs a real pepper and an https origin", () => {
    expect(() => loadWorkerNotifyEnv({ MAPLE_ENV: "staging" })).toThrow(/AUTH_PEPPER_HEX/);
    expect(() => loadWorkerNotifyEnv({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: pepper })).toThrow(/https/);
    expect(() => loadWorkerNotifyEnv({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: pepper, WEB_PUBLIC_ORIGIN: "https://maple.example" })).toThrow(/POSTMARK/);
    const env = loadWorkerNotifyEnv({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: pepper, WEB_PUBLIC_ORIGIN: "https://maple.example", ...postmark });
    expect(env.devShortcuts).toBe(false);
  });
  it("simulated couriers drive by themselves only where dev shortcuts are on, and only when asked", () => {
    const local = { DATABASE_URL: "postgres://m:m@localhost:54320/maple" };
    expect(loadWorkerNotifyEnv(local).mockCourierStepSeconds).toBeNull();
    expect(loadWorkerNotifyEnv({ ...local, MOCK_COURIER_STEP_SECONDS: "20" }).mockCourierStepSeconds).toBe(20);
    expect(loadWorkerNotifyEnv({ ...base, ...postmark, MOCK_COURIER_STEP_SECONDS: "20" }).mockCourierStepSeconds).toBeNull();
  });
  it("production has to say who is writing: legal name, address and support email, all or none", () => {
    const company = { COMPANY_LEGAL_NAME: "Example Holdings Inc.", COMPANY_ADDRESS: "1 Test Street, Toronto, ON M5V 1A1", SUPPORT_EMAIL: "help@maple.example" };
    const production = { ...base, ...postmark, MAPLE_ENV: "production" };
    expect(() => loadWorkerNotifyEnv(production)).toThrow(/COMPANY_LEGAL_NAME/);
    expect(loadWorkerNotifyEnv({ ...production, ...company }).company).toEqual({ legalName: company.COMPANY_LEGAL_NAME, address: company.COMPANY_ADDRESS, email: company.SUPPORT_EMAIL });
    expect(() => loadWorkerNotifyEnv({ ...base, ...postmark, SUPPORT_EMAIL: "help@maple.example" })).toThrow(/partly configured/);
    expect(loadWorkerNotifyEnv({ ...base, ...postmark }).company).toBeNull();
  });
  it("NODE_ENV=production never gets dev shortcuts", () => {
    expect(() => loadWorkerNotifyEnv({ NODE_ENV: "production", DATABASE_URL: "postgres://m:m@localhost/maple" })).toThrow(/MAPLE_ENV/);
  });
  it("provider settings are all-or-nothing per channel", () => {
    expect(loadWorkerNotifyEnv({ ...base, ...postmark })).toMatchObject({ twilio: null });
    expect(() => loadWorkerNotifyEnv({ ...base, POSTMARK_SERVER_TOKEN: "t" })).toThrow(/Postmark is partly configured/);
    const env = loadWorkerNotifyEnv({
      ...base, ...postmark,
      TWILIO_ACCOUNT_SID: `AC${"a".repeat(32)}`, TWILIO_API_KEY_SID: `SK${"b".repeat(32)}`, TWILIO_API_KEY_SECRET: "s".repeat(32), TWILIO_MESSAGING_SERVICE_SID: `MG${"c".repeat(32)}`,
    });
    expect(env.postmark?.messageStream).toBe("outbound");
    expect(env.twilio?.accountSid).toBe(`AC${"a".repeat(32)}`);
    expect(() => loadWorkerNotifyEnv({ ...base, ...postmark, TWILIO_ACCOUNT_SID: "AC123" })).toThrow();
  });

  it("browser push needs all three VAPID settings or none", () => {
    expect(loadWorkerNotifyEnv({ ...base, ...postmark }).vapid).toBeNull();
    const pair = { VAPID_PUBLIC_KEY: `B${"a".repeat(86)}`, VAPID_PRIVATE_KEY: "b".repeat(43), VAPID_SUBJECT: "mailto:ops@maple.example" };
    expect(loadWorkerNotifyEnv({ ...base, ...postmark, ...pair }).vapid?.subject).toBe("mailto:ops@maple.example");
    expect(() => loadWorkerNotifyEnv({ ...base, ...postmark, VAPID_PUBLIC_KEY: pair.VAPID_PUBLIC_KEY })).toThrow(/partly configured/);
    expect(() => loadWorkerNotifyEnv({ ...base, ...postmark, ...pair, VAPID_SUBJECT: "ops" })).toThrow();
  });
});
