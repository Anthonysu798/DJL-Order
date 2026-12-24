// The development keys in the code are public: only a machine that says it is local or ci may use them.
import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { loadWorkerPaymentsEnv } from "./paymentsConfig.ts";

const KEY = "ab".repeat(32);

describe("the worker's keys", () => {
  it("MAPLE_ENV missing, staging or production: no public key, neither for credentials nor for personal data", () => {
    for (const env of [{}, { MAPLE_ENV: "staging" }, { MAPLE_ENV: "production" }, { MAPLE_ENV: "local", NODE_ENV: "production" }]) {
      expect(loadConfig(env).credentialsKey).toBeNull();
      expect(() => loadWorkerPaymentsEnv(env)).toThrow(/PII_KEY_HEX/);
    }
  });
  it("said out loud, or with real keys: fine", () => {
    for (const env of ["local", "ci"]) {
      expect(loadConfig({ MAPLE_ENV: env }).credentialsKey).toHaveLength(32);
      expect(loadWorkerPaymentsEnv({ MAPLE_ENV: env }).piiKey).toHaveLength(32);
    }
    expect(loadConfig({ CREDENTIALS_KEY_HEX: KEY }).credentialsKey).toHaveLength(32);
    expect(loadWorkerPaymentsEnv({ PII_KEY_HEX: KEY }).piiKey).toHaveLength(32);
  });
});
