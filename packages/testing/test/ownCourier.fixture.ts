// A restaurant that connected its own Uber Direct account, on real Postgres. DJL Order has no courier account here, as in
// production. The "Uber" is the mock courier under another name, so it keeps what was sent and which hints a lookup had.
import {
  acceptOrder, cancelApproved, cancelDelivery, connectCourier, credentialsRing, dispatchDelivery, ownCourierFor, pickupInstead, refreshDelivery,
  type BoardDeps, type CommerceDeps, type CourierAccess, type CourierSettingsDeps, type DeliveryDeps, type MerchantActor, type OwnerStep,
} from "@maple/core";
import type { DeliveryAdapter, DeliveryLookupHint, DeliveryQuoteRequest, MockDeliveryAdapter } from "@maple/adapters";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import type { TestDb } from "../src/index.ts";
import { deliver, drain, guestDeliveryReadyToPay, harness, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

export const STORE = seedIds.bobaLab;
const CHATIME = "00000000-0000-7000-8000-000000000100";
export const actorAs = (n: number, role: "OWNER" | "MANAGER" | "STAFF"): MerchantActor =>
  ({ userId: `00000000-0000-7000-8000-00000000000${n}`, merchantIds: [CHATIME], roleFor: (id) => (id === STORE ? role : null) });
export const owner = actorAs(3, "OWNER");
export const manager = actorAs(8, "MANAGER");
export const staff = actorAs(4, "STAFF");
export const KEYS = { provider: "UBER_DIRECT", customer_id: "cus-7788-abcd", client_id: "client-1", client_secret: "uber-top-secret" } as const;

export interface UberTwin { readonly adapter: DeliveryAdapter; readonly quotes: DeliveryQuoteRequest[]; readonly hints: (DeliveryLookupHint | undefined)[]; /** Runs while the next price is being asked. */ meanwhile: (() => Promise<void>) | null }

function uberTwin(mock: MockDeliveryAdapter): UberTwin {
  const twin: UberTwin = {
    quotes: [], hints: [], meanwhile: null,
    adapter: {
      provider: "UBER_DIRECT", check: () => mock.check(), create: (req) => mock.create(req), cancel: (id, reason, known) => { twin.hints.push(known); return mock.cancel(id, reason); },
      get: (id, known) => { twin.hints.push(known); return mock.get(id); },
      quote: async (req) => {
        twin.quotes.push(req);
        const q = await mock.check().then(() => mock.quote(req));
        const run = twin.meanwhile;
        twin.meanwhile = null;
        await run?.();
        return q;
      },
    },
  };
  return twin;
}

export interface OwnCourier {
  readonly h: Harness; readonly uber: UberTwin; readonly opened: unknown[]; readonly settings: CourierSettingsDeps; readonly delivery: DeliveryDeps; readonly board: BoardDeps;
  step(actor?: MerchantActor): OwnerStep;
  connect(): Promise<string>;
  one(sql: string, args?: unknown[]): Promise<Record<string, unknown>>;
  /** Paid, not accepted. */
  paid(): Promise<{ id: string; version: number; totalCents: number; cartId: string }>;
  accept(o: { id: string; version: number }): Promise<void>;
  versionOf(id: string): Promise<number>;
}

export async function ownCourier(db: TestDb): Promise<OwnCourier> {
  await seedProfile(db.owner, "dev");
  await db.owner.query("UPDATE capabilities SET enabled = true WHERE key IN ('delivery.uber_direct', 'delivery.doordash_drive') AND scope_kind = 'GLOBAL'");
  const base = harness(db);
  const uber = uberTwin(base.courier);
  const opened: unknown[] = [];
  const access: CourierAccess = {
    key: credentialsRing("66".repeat(32)), uberDirect: (account) => { opened.push(account); return uber.adapter; },
    doorDashDrive: () => { throw new Error("not in this test"); }, mock: base.courier,
  };
  const sys = { pool: base.sys.pool, clock: base.clock };
  const deps: CommerceDeps = { ...base.deps, fulfillment: { geocodeAddress: null, resolvePostal: null, ...base.deps.fulfillment, courier: null, ownCourier: ownCourierFor(sys, access) } };
  const h: Harness = { ...base, deps };
  const delivery: DeliveryDeps = { ...sys, logger: memoryLogger(), piiKey: h.sys.piiKey, delivery: null, access };
  h.handlers["delivery.create"] = (row) => dispatchDelivery(delivery, row);
  h.handlers["delivery.cancel"] = (row) => cancelDelivery(delivery, row);
  h.handlers["delivery.refresh"] = (row) => refreshDelivery(delivery, row);
  h.handlers["order.cancel_approved"] = (row) => cancelApproved(h.sys, row);
  h.handlers["order.pickup_instead"] = (row) => pickupInstead(h.sys, row);
  const settings: CourierSettingsDeps = { ...sys, access, webOrigin: "https://www.maple.test", livemode: false };
  const board: BoardDeps = { pool: h.deps.pool, clock: h.clock };
  const step = (actor = owner): OwnerStep => ({ actor, storeId: STORE, recentAuthAt: h.clock.now() });
  const one = async (sql: string, args: unknown[] = []) => (await db.owner.query(sql, args)).rows[0] as Record<string, unknown>;
  const versionOf = async (id: string) => (await one("SELECT version FROM orders WHERE id = $1", [id]))["version"] as number;
  let n = 100;
  return {
    h, uber, opened, settings, delivery, board, step, one, versionOf,
    connect: async () => (await connectCourier(settings, step(), KEYS)).accounts[0]?.id ?? "",
    async paid() {
      const c = await guestDeliveryReadyToPay(h, ++n);
      await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
      const o = await orderFor(db.owner, c.checkoutId);
      if (!o) throw new Error("no order");
      return { id: o.id, version: await versionOf(o.id), totalCents: c.totalCents, cartId: c.cartId };
    },
    async accept(o) {
      await acceptOrder(board, staff, { orderId: o.id, expectedVersion: await versionOf(o.id), prepMinutes: 15 });
      for (let i = 0; i < 3; i++) await drain(h);
    },
  };
}
