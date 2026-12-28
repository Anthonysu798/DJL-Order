import { expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { loadPaymentsEnv } from "./paymentsConfig.ts";

const KEY = "ab".repeat(32);
const HOSTED = { DATABASE_URL: "postgres://mcp@db.maple.test/maple", AUTH_PEPPER_HEX: KEY, GOOGLE_MAPS_API_KEY: "m".repeat(39) };
const OAUTH = {
  OAUTH_ISSUER: "https://auth.maple.test", OAUTH_JWKS_URL: "https://auth.maple.test/oauth2/jwks",
  OAUTH_AUTHORIZATION_ENDPOINT: "https://auth.maple.test/oauth2/authorize", OAUTH_TOKEN_ENDPOINT: "https://auth.maple.test/oauth2/token",
};

it("the public development key for personal data only for a machine that says it is local or ci", () => {
  expect(() => loadPaymentsEnv({}, loadConfig(HOSTED))).toThrow(/PII_KEY_HEX/);
  for (const env of ["local", "ci"]) expect(loadPaymentsEnv({ MAPLE_ENV: env }, loadConfig({ MAPLE_ENV: env })).piiKey).toHaveLength(32);
});

it("RT-212: a server that forgot MAPLE_ENV takes itself for production, and never links customers to localhost", () => {
  expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  expect(loadConfig(HOSTED)).toMatchObject({ mapleEnv: "production", devShortcuts: false });
  const pay = { PAYMENTS_ADAPTER: "stripe", PII_KEY_HEX: KEY, STRIPE_RK_API: "rk_test_x", STRIPE_PUBLISHABLE_KEY: "pk_test_x" };
  expect(() => loadPaymentsEnv(pay, loadConfig(HOSTED))).toThrow(/WEB_PUBLIC_ORIGIN must be https/);
  expect(loadPaymentsEnv({ ...pay, WEB_PUBLIC_ORIGIN: "https://www.maple.test" }, loadConfig(HOSTED)).webOrigin).toBe("https://www.maple.test");
});

it("the sign-in service: all four https settings, or none and then guests only", () => {
  expect(loadConfig(HOSTED).oauth).toBeNull();
  expect(loadConfig({ ...HOSTED, OAUTH_ISSUER: "", OAUTH_JWKS_URL: "", OAUTH_AUTHORIZATION_ENDPOINT: "", OAUTH_TOKEN_ENDPOINT: "" }).oauth).toBeNull();
  expect(loadConfig({ ...HOSTED, ...OAUTH }).oauth).toMatchObject({ issuer: "https://auth.maple.test" });
  expect(() => loadConfig({ ...HOSTED, ...OAUTH, OAUTH_TOKEN_ENDPOINT: undefined })).toThrow(/or none/);
  expect(() => loadConfig({ ...HOSTED, ...OAUTH, OAUTH_ISSUER: "http://localhost:4300" })).toThrow(/https/);
  expect(loadConfig({ MAPLE_ENV: "local" }).oauth?.issuer).toBe("http://localhost:4300");
});
