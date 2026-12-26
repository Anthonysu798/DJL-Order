// Security review M2: test-only payment shortcuts (mock adapter, test-card endpoint, public dev keys) exist only on a
// local/ci API bound to loopback. A deployed server fails closed even when MAPLE_ENV is forgotten.
import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { loadPaymentsEnv } from "./paymentsConfig.ts";

const PEPPER = "a".repeat(64);
const PII = "b".repeat(64);
const MAPS = { GOOGLE_MAPS_API_KEY: "m".repeat(39), TRUSTED_IP_HEADER: "fly-client-ip", EDGE_PROXY_SECRET: "e".repeat(32), DATABASE_URL: "postgres://api@db.maple.test/maple" };

describe("dev shortcuts", () => {
  it("are on for a local API on loopback (the defaults)", () => {
    expect(loadConfig({})).toMatchObject({ mapleEnv: "local", devShortcuts: true });
    expect(loadConfig({ MAPLE_ENV: "ci" }).devShortcuts).toBe(true);
  });

  it("are off when the API listens beyond loopback, even with MAPLE_ENV unset", () => {
    const config = loadConfig({ API_BIND_HOST: "0.0.0.0", AUTH_PEPPER_HEX: PEPPER, ...MAPS });
    expect(config.devShortcuts).toBe(false);
    expect(() => loadConfig({ API_BIND_HOST: "0.0.0.0" })).toThrow(/AUTH_PEPPER_HEX/);
  });

  it("are off for staging and production", () => {
    expect(loadConfig({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: PEPPER, ...MAPS }).devShortcuts).toBe(false);
    expect(() => loadConfig({ MAPLE_ENV: "staging" })).toThrow(/AUTH_PEPPER_HEX/);
  });

  it("a deployed API refuses to start with the dozen areas of the mock address lookup", () => {
    expect(loadConfig({}).mapsApiKey).toBeNull();
    expect(() => loadConfig({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: PEPPER })).toThrow(/GOOGLE_MAPS_API_KEY/);
  });

  it("a deployed API refuses to start without the header its limits per visitor need", () => {
    expect(() => loadConfig({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: PEPPER, ...MAPS, TRUSTED_IP_HEADER: undefined })).toThrow(/TRUSTED_IP_HEADER/);
    expect(() => loadConfig({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: PEPPER, ...MAPS, EDGE_PROXY_SECRET: undefined })).toThrow(/EDGE_PROXY_SECRET/);
    // RT-021: never the local database's superuser by default.
    expect(() => loadConfig({ MAPLE_ENV: "staging", AUTH_PEPPER_HEX: PEPPER, ...MAPS, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it("without them, the mock adapter and the public PII key are refused", () => {
    const mode = { devShortcuts: false, mapleEnv: "staging" };
    expect(() => loadPaymentsEnv({}, mode)).toThrow(/PAYMENTS_ADAPTER=stripe/);
    expect(() => loadPaymentsEnv({ PAYMENTS_ADAPTER: "mock", PII_KEY_HEX: PII }, mode)).toThrow(/PAYMENTS_ADAPTER=stripe/);
    expect(() => loadPaymentsEnv({ PAYMENTS_ADAPTER: "stripe" }, mode)).toThrow(/PII_KEY_HEX/);
  });

  it("DJL Order's GST/HST number is optional, and refused when it can't be one", () => {
    expect(loadConfig({}).gstHstNumber).toBe("");
    expect(loadConfig({ MAPLE_GST_HST_NUMBER: "123456789RT0001" }).gstHstNumber).toBe("123456789RT0001");
    expect(() => loadConfig({ MAPLE_GST_HST_NUMBER: "123456789" })).toThrow(/123456789RT0001/);
  });

  it("carries both PII keys while one replaces the other (SEC-022)", () => {
    const mode = { devShortcuts: false, mapleEnv: "staging" };
    const stripe = { PAYMENTS_ADAPTER: "stripe", PII_KEY_HEX: PII, STRIPE_RK_API: "rk_test_x", STRIPE_PUBLISHABLE_KEY: "pk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_V2_WEBHOOK_SECRET: "whsec_y" };
    expect(loadPaymentsEnv(stripe, mode).piiKey).toHaveLength(32);
    expect(loadPaymentsEnv({ ...stripe, PII_KEY_PREVIOUS_HEX: "c".repeat(64) }, mode).piiKey).toHaveLength(64);
    expect(() => loadPaymentsEnv({ ...stripe, PII_KEY_PREVIOUS_HEX: PII }, mode)).toThrow(/old key/);
  });

  it("with them, mock is the default and the checkout metadata carries the tier", () => {
    expect(loadPaymentsEnv({ MAPLE_ENV: "ci" }, { devShortcuts: true, mapleEnv: "ci" })).toMatchObject({ adapter: { provider: "mock" }, env: "ci" });
  });

  it("ADMIN_IP_ALLOWLIST: empty is no restriction, and one bad entry stops the start (09 §1)", () => {
    expect(loadConfig({}).adminIpAllowlist).toEqual([]);
    expect(loadConfig({ ADMIN_IP_ALLOWLIST: "203.0.113.0/24, 2001:db8::/32" }).adminIpAllowlist).toMatchObject([{ family: 4, bits: 24 }, { family: 6, bits: 32 }]);
    expect(() => loadConfig({ ADMIN_IP_ALLOWLIST: "203.0.113.0/24, office" })).toThrow(/ADMIN_IP_ALLOWLIST: "office"/);
  });

  it("the public development keys only for a machine that says it is local or ci", () => {
    expect(() => loadPaymentsEnv({}, loadConfig({}))).toThrow(/PII_KEY_HEX/);
    expect(loadPaymentsEnv({ PII_KEY_HEX: PII }, loadConfig({})).piiKey).toHaveLength(32);
    expect(loadConfig({}).credentialsKey).toBeNull();
    for (const env of ["local", "ci"]) expect(loadConfig({ MAPLE_ENV: env }).credentialsKey).toHaveLength(32);
  });
});
