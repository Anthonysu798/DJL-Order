import { describe, expect, it } from "vitest";
import { loadDeliverectEnv, loadSquareEnv } from "./posConfig.ts";

const FULL = { SQUARE_APP_ID: "sandbox-sq0idb-abcdefghijk", SQUARE_WEBHOOK_SIGNATURE_KEY: "k".repeat(22), SQUARE_WEBHOOK_URL: "https://api.example.ca/v1/webhooks/square" };

describe("Square settings of the api", () => {
  it("none: off; all: on; some: refuses to start", () => {
    expect(loadSquareEnv({ SQUARE_APP_ID: "", SQUARE_ENVIRONMENT: "sandbox" }, "local")).toBeNull();
    expect(loadSquareEnv(FULL, "staging")).toMatchObject({ environment: "sandbox", applicationId: FULL.SQUARE_APP_ID });
    expect(() => loadSquareEnv({ ...FULL, SQUARE_WEBHOOK_SIGNATURE_KEY: "" }, "staging")).toThrow(/together/);
    expect(() => loadSquareEnv({ ...FULL, SQUARE_WEBHOOK_URL: "http://api.example.ca/x" }, "staging")).toThrow();
  });
  it("real restaurants' Square only in production, and never the sandbox there", () => {
    expect(() => loadSquareEnv({ ...FULL, SQUARE_ENVIRONMENT: "production" }, "staging")).toThrow(/production/);
    expect(() => loadSquareEnv(FULL, "production")).toThrow(/production/);
    expect(loadSquareEnv({ ...FULL, SQUARE_ENVIRONMENT: "production", SQUARE_APP_ID: "sq0idp-abcdefghijk" }, "production")?.environment).toBe("production");
  });
});

describe("Deliverect settings of the api", () => {
  const BASE = { DELIVERECT_WEBHOOK_BASE_URL: "https://api.example.ca/" };
  it("none: off; staging needs only our address; production also our own secret", () => {
    expect(loadDeliverectEnv({ DELIVERECT_ENVIRONMENT: "staging", DELIVERECT_WEBHOOK_BASE_URL: "" }, "local")).toBeNull();
    expect(loadDeliverectEnv(BASE, "staging")).toEqual({ environment: "staging", webhookBase: "https://api.example.ca", webhookSecret: null, testStoresOnly: true });
    expect(() => loadDeliverectEnv({ ...BASE, DELIVERECT_ENVIRONMENT: "production" }, "production")).toThrow(/SECRET/);
    expect(loadDeliverectEnv({ ...BASE, DELIVERECT_ENVIRONMENT: "production", DELIVERECT_WEBHOOK_SECRET: "s".repeat(20) }, "production")?.webhookSecret).toBe("s".repeat(20));
    expect(() => loadDeliverectEnv({ DELIVERECT_WEBHOOK_SECRET: "s".repeat(20) }, "staging")).toThrow(/BASE_URL/);
  });
  it("without a secret of our own only test stores, unless the machine says it is local or ci", () => {
    const only = (raw: Record<string, string>, tier = "local") => loadDeliverectEnv({ ...BASE, ...raw }, tier)?.testStoresOnly;
    expect(only({ MAPLE_ENV: "staging" }, "staging")).toBe(true);
    expect(only({})).toBe(true); // forgot to say anything
    expect([only({ MAPLE_ENV: "local" }), only({ MAPLE_ENV: "ci" }, "ci")]).toEqual([false, false]);
    expect(only({ MAPLE_ENV: "staging", DELIVERECT_WEBHOOK_SECRET: "s".repeat(20) }, "staging")).toBe(false);
  });
  it("each environment only where it belongs", () => {
    expect(() => loadDeliverectEnv(BASE, "production")).toThrow(/production/);
    expect(() => loadDeliverectEnv({ ...BASE, DELIVERECT_ENVIRONMENT: "production", DELIVERECT_WEBHOOK_SECRET: "s".repeat(20) }, "staging")).toThrow(/production/);
  });
});
