// Shared setup for the checkout → payment integration tests: real Postgres + RLS, the mock payments adapter, and a
// webhook "delivery" that goes through the same record → outbox → processor path as the API and worker.
import { destinationHash } from "@maple/app-api/testkit";
import { InMemoryMockPaymentsStore, MockDeliveryAdapter, MockPaymentsAdapter, mockAddressGeocoder, mockGeocoder, type MockStripeEvent, type MockThinEvent } from "@maple/adapters";
import { fixedClock, type TestClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import type { ClientBase } from "pg";
import {
  type AuthorizedDeps, autoAcceptTestOrder, capturePayment, checkWebhookConflict, resumeStoreOrders, stopStoreOrders, type CommerceDeps, createCart, createCheckout, createQuote, type CustomerActor, dispatchOnce, expireUnaccepted, openCheckoutSession, type OutboxHandlers, payCheckout, processPaymentEvent, recordPaymentWebhook, refundPlatformFee, setCheckoutAddress, setCheckoutContact, submitRefund, updateCart, voidPayment,
} from "@maple/core";
import type { TestDb } from "../src/index.ts";

export const BOBA_SLUG = "boba-lab-king";
export const BOBA_ACCOUNT = "acct_mock_seed_000001";

export const MILK_TEA_OPTIONS = [
  { group_key: "size", option_key: "m", quantity: 1 }, { group_key: "sugar", option_key: "s70", quantity: 1 }, { group_key: "ice", option_key: "regular", quantity: 1 },
];

export interface Harness {
  readonly clock: TestClock;
  readonly mock: MockPaymentsAdapter;
  readonly deps: CommerceDeps;
  readonly sys: AuthorizedDeps;
  readonly handlers: OutboxHandlers;
  /** The one courier twin used for quotes (API) and dispatch (worker), so quote ids resolve. */
  readonly courier: MockDeliveryAdapter;
}

export function harness(db: TestDb): Harness {
  const clock = fixedClock("2027-01-15T17:00:00Z"); // Friday 12:00 Toronto; Boba Lab is open 10–22
  const mock = new MockPaymentsAdapter({ store: new InMemoryMockPaymentsStore(), clock: () => clock.now() });
  const pepper = Buffer.alloc(32, 7);
  const courier = new MockDeliveryAdapter({ clock: () => clock.now() });
  const area = mockGeocoder();
  const deps: CommerceDeps = {
    pool: db.poolAs("app_rw"), clock, payments: mock, tokenPepper: pepper, piiKey: Buffer.alloc(32, 9),
    normalizeEmail: (e) => (e.includes("@") ? e.trim().toLowerCase() : null),
    emailHash: (e) => destinationHash(e, pepper),
    webOrigin: "https://www.maple.test", termsVersion: "test-terms-1", env: "ci",
    fulfillment: {
      courier, geocodeAddress: mockAddressGeocoder().geocodeAddress,
      resolvePostal: async (postalCode) => area.resolve({ postalCode }),
    },
  };
  const sys: AuthorizedDeps = { pool: db.poolAs("app_system"), clock, payments: mock, logger: memoryLogger(), piiKey: deps.piiKey };
  const handlers: OutboxHandlers = {
    "webhook.process": (row) => processPaymentEvent(sys, row),
    "webhook.conflict_check": (row) => checkWebhookConflict(sys, row),
    "store.resume_orders": (row) => resumeStoreOrders(sys, row),
    "store.stop_orders": (row) => stopStoreOrders(sys, row),
    "payment.capture": (row) => capturePayment(sys, row),
    "payment.void": (row) => voidPayment(sys, row),
    "payment.refund": (row) => submitRefund(sys, row),
    "appfee.refund": (row) => refundPlatformFee(sys, row),
    "order.deadline_timer": (row) => expireUnaccepted(sys, row),
    "order.auto_accept": (row) => autoAcceptTestOrder(sys, row),
  };
  return { clock, mock, deps, sys, handlers, courier };
}

/** Runs the outbox until nothing is due (bounded). */
export async function drain(h: Harness): Promise<void> {
  for (let i = 0; i < 10; i++) {
    const r = await dispatchOnce({ pool: h.sys.pool, now: h.clock.now(), logger: memoryLogger(), handlers: h.handlers });
    if (r.claimed === 0) return;
  }
}

/** What the API's webhook route does after verifying the signature, then the worker. */
export async function deliver(h: Harness, events: ReadonlyArray<MockStripeEvent>): Promise<void> {
  for (const e of events) {
    await recordPaymentWebhook(h.deps.pool, {
      provider: "stripe", eventId: e.id, type: e.type, account: e.account, objectId: e.data.object.id, livemode: false, rawBody: JSON.stringify(e),
    }, h.clock.now());
  }
  await drain(h);
}

export async function deliverThin(h: Harness, e: MockThinEvent): Promise<void> {
  await recordPaymentWebhook(h.deps.pool, {
    provider: "stripe_v2", eventId: e.id, type: e.type, account: null, objectId: e.related_object.id, livemode: false, rawBody: JSON.stringify(e),
  }, h.clock.now());
  await drain(h);
}

export interface PaidCheckout { checkoutId: string; cartId: string; actor: CustomerActor; clientSecret: string; totalCents: number }

/** Guest: cart → 2 milk teas → quote → checkout link → open → contact → Pay (session created, not yet confirmed). */
export async function guestReadyToPay(h: Harness, n = 1, quantity = 2): Promise<PaidCheckout> {
  const created = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "PICKUP" }, channel: "WEB", userId: null });
  const cartId = created.cart.cart_id;
  const actor: CustomerActor = { kind: "guest_cart", cartId };
  const cart = await updateCart(h.deps, actor, {
    cartId, idempotencyKey: `add-${cartId}`, body: { expected_revision: created.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity, options: MILK_TEA_OPTIONS }] },
  });
  const quote = await createQuote(h.deps, actor, { cartId, body: { expected_revision: cart.revision, fulfillment: "PICKUP" } });
  const checkout = await createCheckout(h.deps, actor, { quote_id: quote.quote_id, quote_hash: quote.quote_hash });
  const key = new URL(checkout.checkout_url).hash.replace("#k=", "");
  await openCheckoutSession(h.deps, checkout.checkout_id, key);
  await setCheckoutContact(h.deps, actor, checkout.checkout_id, {
    email: `guest${n}@example.test`, phone: "+14165550199", first_name: "Wei", last_initial: "L", marketing_opt_in: false,
  });
  const pay = await payCheckout(h.deps, actor, checkout.checkout_id);
  return { checkoutId: checkout.checkout_id, cartId, actor, clientSecret: pay.client_secret, totalCents: pay.total_cents };
}

export interface DeliveryAddress { line1: string; line2?: string | null; postal_code: string; city?: string; leave_at_door?: boolean; notes?: string | null }
export const NEAR_BOBA: DeliveryAddress = { line1: "100 Queen's Park", postal_code: "M5S 1A1", line2: "Unit 4", notes: "Buzz 104" };

export interface DeliveryCheckout { checkoutId: string; cartId: string; actor: CustomerActor }

/** Guest delivery up to the address step: DELIVERY cart → PROVISIONAL quote → link → open → contact (with phone). */
export async function guestDeliveryCheckout(h: Harness, n = 1): Promise<DeliveryCheckout> {
  const created = await createCart(h.deps, { body: { store_slug: BOBA_SLUG, fulfillment: "DELIVERY" }, channel: "WEB", userId: null });
  const cartId = created.cart.cart_id;
  const actor: CustomerActor = { kind: "guest_cart", cartId };
  const cart = await updateCart(h.deps, actor, {
    cartId, idempotencyKey: `add-${cartId}`, body: { expected_revision: created.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 2, options: MILK_TEA_OPTIONS }] },
  });
  const quote = await createQuote(h.deps, actor, { cartId, body: { expected_revision: cart.revision, fulfillment: "DELIVERY" } });
  const checkout = await createCheckout(h.deps, actor, { quote_id: quote.quote_id, quote_hash: quote.quote_hash });
  const key = new URL(checkout.checkout_url).hash.replace("#k=", "");
  await openCheckoutSession(h.deps, checkout.checkout_id, key);
  await setCheckoutContact(h.deps, actor, checkout.checkout_id, {
    email: `courier${n}@example.test`, phone: "+14165550199", first_name: "Wei", last_initial: "L", marketing_opt_in: false,
  });
  return { checkoutId: checkout.checkout_id, cartId, actor };
}

export function addressBody(address: DeliveryAddress = NEAR_BOBA, province: "ON" | "QC" | "BC" = "ON") {
  return {
    line1: address.line1, line2: address.line2 ?? null, city: address.city ?? "Toronto", province, postal_code: address.postal_code,
    notes: address.notes ?? null, leave_at_door: address.leave_at_door ?? false, save: false,
  };
}

/** Guest delivery all the way to Pay: … contact → address on the page (FINAL quote) → Pay. */
export async function guestDeliveryReadyToPay(h: Harness, n = 1, address: DeliveryAddress = NEAR_BOBA): Promise<PaidCheckout> {
  const c = await guestDeliveryCheckout(h, n);
  await setCheckoutAddress(h.deps, c.actor, c.checkoutId, addressBody(address));
  const pay = await payCheckout(h.deps, c.actor, c.checkoutId);
  return { ...c, clientSecret: pay.client_secret, totalCents: pay.total_cents };
}

export const seedIds = { bobaLab: "00000000-0000-7000-8000-000000000101" };

export async function orderFor(pool: ClientBase, checkoutId: string): Promise<{ id: string; payment_status: string; fulfillment_status: string; refund_status: string } | undefined> {
  const r = await pool.query("SELECT id, payment_status, fulfillment_status, refund_status FROM orders WHERE checkout_id = $1", [checkoutId]);
  return r.rows[0];
}
