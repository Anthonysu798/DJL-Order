// Shared setup for MCP tool integration tests: real Postgres + RLS (dev seed), the mock payments adapter, and the
// in-process MCP app with a local JWKS. Paying happens the way a browser + Stripe would: core checkout calls, then a
// signed mock event through the webhook → outbox → processor path.
import { createHmac } from "node:crypto";
import { InMemoryMockPaymentsStore, MockDeliveryAdapter, MockPaymentsAdapter, mockAddressGeocoder, mockGeocoder } from "@maple/adapters";
import {
  autoAcceptTestOrder, capturePayment, dispatchOnce, openCheckoutSession, payCheckout, processPaymentEvent, recordPaymentWebhook, resolveLinkedUser, setCheckoutContact,
  voidPayment, type AuthorizedDeps, type CommerceDeps, type CustomerActor,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { fixedClock, type TestClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import { makeHarness, RateLimiter, type McpServices } from "@maple/app-mcp/testkit";
import { createTestDb, type TestDb } from "../src/index.ts";

type Client = Awaited<ReturnType<Awaited<ReturnType<typeof makeHarness>>["connect"]>>;

export const BOBA = "boba-lab-king";
export const MILK_TEA = [
  { group_key: "size", option_key: "m", quantity: 1 }, { group_key: "sugar", option_key: "s70", quantity: 1 }, { group_key: "ice", option_key: "regular", quantity: 1 },
];
export const ALICE = "seed|alice@test.maple";
export const BOB = "seed|bob@test.maple";
export const ALL_SCOPES = "orders:read orders:write addresses:read";

export interface World {
  readonly db: TestDb;
  readonly clock: TestClock;
  readonly mock: MockPaymentsAdapter;
  readonly commerce: CommerceDeps;
  readonly sys: AuthorizedDeps;
  services(): McpServices;
}

/** `delivery` adds the courier twin, so delivery can be quoted. `template`: an already seeded database to copy. */
export async function createWorld(opts: { delivery?: boolean; template?: string } = {}): Promise<World> {
  const db = await createTestDb(opts.template ? { template: opts.template } : {});
  if (!opts.template) await seedProfile(db.owner, "dev");
  const clock = fixedClock("2027-01-15T17:00:00Z"); // Friday noon in Toronto: Boba Lab is open
  const mock = new MockPaymentsAdapter({ store: new InMemoryMockPaymentsStore(), clock: () => clock.now() });
  const pepper = Buffer.alloc(32, 7);
  const pool = db.poolAs("app_rw");
  const commerce: CommerceDeps = {
    pool, clock, payments: mock, tokenPepper: pepper, piiKey: Buffer.alloc(32, 9),
    normalizeEmail: (e) => (e.includes("@") ? e.trim().toLowerCase() : null),
    emailHash: (e) => createHmac("sha256", pepper).update(e).digest(),
    webOrigin: "https://www.maple.test", termsVersion: "test-terms-1", env: "ci",
    ...(opts.delivery ? { fulfillment: {
      courier: new MockDeliveryAdapter({ clock: () => clock.now() }), geocodeAddress: mockAddressGeocoder().geocodeAddress,
      resolvePostal: async (postalCode: string) => mockGeocoder().resolve({ postalCode }),
    } } : {}),
  };
  const sys: AuthorizedDeps = { pool: db.poolAs("app_system"), clock, payments: mock, logger: memoryLogger(), piiKey: commerce.piiKey };
  // A fresh limiter per harness so one test's guest carts never count against another's (06 §10 is per IP).
  const services = (): McpServices => ({
    commerce, search: { pool, clock, geocoder: mockGeocoder() },
    resolveUser: (subject) => resolveLinkedUser({ pool, clock }, subject),
    savedPayClients: { CLAUDE: new Set(["test-client"]), CHATGPT: new Set(["test-client"]) }, limiter: new RateLimiter(() => clock.now().getTime()), friendsCanJoin: async () => true, widgets: new Map(),
  });
  return { db, clock, mock, commerce, sys, services };
}

export type Structured = Record<string, unknown>;

export async function call(client: Client, name: string, args: Structured, requestMeta?: Structured): Promise<{ isError: boolean; data: Structured; meta: Structured }> {
  const r = await client.callTool({ name, arguments: args, ...(requestMeta ? { _meta: requestMeta } : {}) });
  return { isError: r.isError === true, data: (r.structuredContent ?? {}) as Structured, meta: (r._meta ?? {}) as Structured };
}

export function errorCode(r: { data: Structured }): unknown {
  return (r.data.error as { code?: string } | undefined)?.code;
}

export async function connected(world: World, opts: { sub?: string; scope?: string; userAgent?: string } = {}) {
  const h = await makeHarness({ services: world.services(), ...(opts.userAgent ? { userAgent: opts.userAgent } : {}) });
  const token = opts.sub ? await h.sign({ sub: opts.sub, scope: opts.scope ?? ALL_SCOPES }) : undefined;
  return h.connect("legacy", token);
}

/** Guest through MCP: create_cart → update_cart → quote_order → create_checkout_link. */
export async function guestCheckoutLink(client: Client) {
  const created = await call(client, "create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
  const cartId = created.data.cart_id as string;
  const cartToken = created.data.cart_token as string;
  const cart = await call(client, "update_cart", {
    cart_id: cartId, cart_token: cartToken, expected_revision: created.data.revision,
    operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 2, options: MILK_TEA }],
  });
  const quote = await call(client, "quote_order", {
    cart_id: cartId, cart_token: cartToken, expected_revision: cart.data.revision, fulfillment: "PICKUP",
  });
  const link = await call(client, "create_checkout_link", {
    cart_id: cartId, cart_token: cartToken, quote_id: quote.data.quote_id, quote_hash: quote.data.quote_hash,
  });
  return { cartId, cartToken, quote, link };
}

/** What the payer's browser + Stripe do after the agent hands over the link. */
export async function pay(world: World, actor: CustomerActor, checkoutUrl: string, checkoutId: string): Promise<void> {
  const key = new URL(checkoutUrl).hash.replace("#k=", "");
  await openCheckoutSession(world.commerce, checkoutId, key);
  await setCheckoutContact(world.commerce, actor, checkoutId, {
    email: "payer@example.test", phone: "+14165550199", first_name: "Wei", last_initial: "L", marketing_opt_in: false,
  });
  const p = await payCheckout(world.commerce, actor, checkoutId);
  for (const e of world.mock.simulateConfirm(p.client_secret, "authorize")) {
    await recordPaymentWebhook(world.commerce.pool, {
      provider: "stripe", eventId: e.id, type: e.type, account: e.account, objectId: e.data.object.id, livemode: false, rawBody: JSON.stringify(e),
    }, world.commerce.clock.now());
  }
  await drain(world);
}

/** Somebody confirmed to drive for this store: without one, its own delivery is not offered (05 §5). */
export async function addDriver(world: World, slug: string): Promise<void> {
  await world.db.owner.query(
    `INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by, verified_at)
     SELECT gen_random_uuid(), s.id, 'Test Driver', '\\x01', '\\x01', 'ACTIVE', (SELECT id FROM users LIMIT 1), now() FROM stores s WHERE s.slug = $1`, [slug]);
}

export async function drain(world: World): Promise<void> {
  const handlers = {
    "webhook.process": (row: Parameters<typeof processPaymentEvent>[1]) => processPaymentEvent(world.sys, row),
    "payment.void": (row: Parameters<typeof voidPayment>[1]) => voidPayment(world.sys, row),
    "payment.capture": (row: Parameters<typeof capturePayment>[1]) => capturePayment(world.sys, row),
    "order.auto_accept": (row: Parameters<typeof autoAcceptTestOrder>[1]) => autoAcceptTestOrder(world.sys, row),
  };
  for (let i = 0; i < 10; i++) {
    const r = await dispatchOnce({ pool: world.sys.pool, now: world.sys.clock.now(), logger: memoryLogger(), handlers });
    if (r.claimed === 0) return;
  }
}
