import { expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { loadPaymentsEnv } from "./paymentsConfig.ts";

it("the public development key for personal data only for a machine that says it is local or ci", () => {
  expect(() => loadPaymentsEnv({}, loadConfig({}))).toThrow(/PII_KEY_HEX/);
  expect(loadPaymentsEnv({ PII_KEY_HEX: "ab".repeat(32) }, loadConfig({})).piiKey).toHaveLength(32);
  for (const env of ["local", "ci"]) expect(loadPaymentsEnv({ MAPLE_ENV: env }, loadConfig({ MAPLE_ENV: env })).piiKey).toHaveLength(32);
});
