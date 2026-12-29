import { expect, it } from "vitest";
import { createPaymentsAdapter, forTier, type PaymentsAdapterConfig } from "./index.ts";

const stripe = (apiKey: string): PaymentsAdapterConfig => ({ provider: "stripe", apiKey, publishableKey: "pk_x", webhookSecret: "whsec_x", thinWebhookSecret: "whsec_y" });
const start = (key: string, mapleEnv: string, termsVersion: string) => createPaymentsAdapter(forTier(stripe(key), { mapleEnv, termsVersion }));

it("live keys: only in production, and only once the terms are approved", () => {
  expect(start("rk_live_x", "production", "2027-01-10")).toBeTruthy(); // no server could take a real payment before: nothing ever set allowLive
  expect(() => start("rk_live_x", "production", "2026-12-24-draft")).toThrow(/draft/);
  expect(() => start("rk_live_x", "staging", "2027-01-10")).toThrow(/production only/);
});

it("test keys work on every tier, also while the terms are a draft", () => {
  for (const env of ["local", "staging", "production"]) expect(start("rk_test_x", env, "2026-12-24-draft")).toBeTruthy();
  expect(forTier({ provider: "mock" }, { mapleEnv: "local", termsVersion: "x-draft" })).toEqual({ provider: "mock" });
});
