// Picks the payments provider for a composition root (apps/*/container.ts). PAYMENTS_ADAPTER=mock → the mock twin
// (local + CI without Stripe keys); anything else → Stripe, which accepts only restricted keys and refuses live keys
// unless `allowLive` is explicitly set (AGENTS §5).
import { MockPaymentsAdapter, type MockPaymentsAdapterOptions } from "./mock/MockPaymentsAdapter.ts";
import { FileMockPaymentsStore } from "./mock/mockStore.ts";
import { assertRestrictedKey } from "./restrictedKey.ts";
import { StripePaymentsAdapter, type StripePaymentsConfig } from "./stripe/StripePaymentsAdapter.ts";
import type { PaymentsAdapter } from "./types.ts";

export interface MockPaymentsFactoryConfig extends Omit<MockPaymentsAdapterOptions, "store"> {
  readonly provider: "mock";
  /** Directory for the shared JSON store (api + worker); omit for an in-memory store. */
  readonly storeDir?: string;
}

export interface StripePaymentsFactoryConfig extends StripePaymentsConfig {
  readonly provider: "stripe";
}

export type PaymentsAdapterConfig = MockPaymentsFactoryConfig | StripePaymentsFactoryConfig;

export function createPaymentsAdapter(config: PaymentsAdapterConfig): PaymentsAdapter {
  if (config.provider === "mock") {
    const { storeDir, clock, webhookSecret, thinWebhookSecret } = config;
    return new MockPaymentsAdapter({
      ...(storeDir !== undefined ? { store: new FileMockPaymentsStore(storeDir) } : {}),
      ...(clock !== undefined ? { clock } : {}),
      ...(webhookSecret !== undefined ? { webhookSecret } : {}),
      ...(thinWebhookSecret !== undefined ? { thinWebhookSecret } : {}),
    });
  }
  assertRestrictedKey(config.apiKey, config.allowLive === true);
  return new StripePaymentsAdapter(config);
}
