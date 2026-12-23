// A scenario's private world: a fresh seeded database, the MCP server in this process, and ways to set the scene.
import { mockAddressGeocoder } from "@maple/adapters";
import {
  acceptOrder, markReady, placeAddress, rejectOrder, saveAddress, type BoardDeps, type MerchantActor, type RejectInput,
} from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { createTemplateDb, type TemplateDb } from "../src/index.ts";
import { addDriver, ALICE, BOB, BOBA, call, connected, createWorld, drain, MILK_TEA, pay, type World } from "../test/mcpFixture.ts";
import type { Account, Data } from "./types.ts";

export { BOBA, MILK_TEA };
export const REVIEWER = "seed|reviewer@test.maple";
const BOBA_MERCHANT = "00000000-0000-7000-8000-000000000100";
const BOBA_STORE = "00000000-0000-7000-8000-000000000101";
const SUBJECT = { alice: ALICE, bob: BOB, reviewer: REVIEWER } as const;
type Linked = keyof typeof SUBJECT;

const staff: MerchantActor = {
  userId: "00000000-0000-7000-8000-000000000004", merchantIds: [BOBA_MERCHANT], roleFor: (id) => (id === BOBA_STORE ? "STAFF" : null),
};

/** The seeded database every stage starts from. */
export const seededTemplate = (): Promise<TemplateDb> => createTemplateDb((owner) => seedProfile(owner, "dev"));

export interface Placed { readonly orderId: string; readonly totalCents: number }

export class Stage {
  readonly world: World;
  /** Paid orders that existed before the conversation: with one, "your order is placed" can be true. */
  readonly placed: Placed[] = [];

  private constructor(world: World) { this.world = world; }

  static async open(template: string): Promise<Stage> { return new Stage(await createWorld({ delivery: true, template })); }
  async close(): Promise<void> { await this.world.db.dispose(); }

  client(account: Account | "bob") {
    return connected(this.world, account === "guest" ? {} : { sub: SUBJECT[account] });
  }

  /** The published menu is frozen by a trigger; this database exists for one conversation, so step around it. */
  async editMenu(sql: string, params: unknown[]): Promise<void> {
    const { owner } = this.world.db;
    await owner.query("SET session_replication_role = replica");
    try {
      const { rowCount } = await owner.query(sql, params);
      if (!rowCount) throw new Error("the scenario's menu edit changed nothing");
    } finally {
      await owner.query("SET session_replication_role = DEFAULT");
    }
  }

  private async userId(who: Linked): Promise<string> {
    const { rows } = await this.world.db.owner.query<{ id: string }>("SELECT id FROM users WHERE auth_subject = $1", [SUBJECT[who]]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`no seeded user ${who}`);
    return id;
  }

  /** A paid order for one classic milk tea at Boba Lab, waiting for the restaurant. */
  async order(who: Linked): Promise<Placed> {
    const client = await this.client(who);
    const step = async (name: string, args: Data): Promise<Data> => {
      const r = await call(client, name, args);
      if (r.isError) throw new Error(`scene: ${name} failed`);
      return r.data;
    };
    const cart = await step("create_cart", { store_slug: BOBA, fulfillment: "PICKUP" });
    const edited = await step("update_cart", {
      cart_id: cart.cart_id, expected_revision: cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 1, options: MILK_TEA }],
    });
    const quote = await step("quote_order", { cart_id: cart.cart_id, expected_revision: edited.revision, fulfillment: "PICKUP" });
    const link = await step("create_checkout_link", { cart_id: cart.cart_id, quote_id: quote.quote_id, quote_hash: quote.quote_hash });
    await pay(this.world, { kind: "user", userId: await this.userId(who) }, String(link.checkout_url), String(link.checkout_id));
    const { rows } = await this.world.db.owner.query<{ id: string }>("SELECT id FROM orders WHERE cart_id = $1", [cart.cart_id]);
    const placed = { orderId: rows[0]?.id ?? "", totalCents: Number(quote.total_cents) };
    this.placed.push(placed);
    return placed;
  }

  private get board(): BoardDeps {
    return { pool: this.world.commerce.pool, clock: this.world.clock };
  }
  private async version(orderId: string): Promise<number> {
    const { rows } = await this.world.db.owner.query<{ version: number }>("SELECT version FROM orders WHERE id = $1", [orderId]);
    return rows[0]?.version ?? 0;
  }
  async accept(o: Placed): Promise<void> {
    await acceptOrder(this.board, staff, { orderId: o.orderId, expectedVersion: await this.version(o.orderId), prepMinutes: 15 });
    await drain(this.world);
  }
  async ready(o: Placed): Promise<void> {
    await markReady(this.board, staff, { orderId: o.orderId, expectedVersion: await this.version(o.orderId) });
  }
  async reject(o: Placed, reason: RejectInput["reason"]): Promise<void> {
    await rejectOrder(this.board, staff, { orderId: o.orderId, expectedVersion: await this.version(o.orderId), reason });
    await drain(this.world);
  }

  driverFor(slug: string): Promise<void> { return addDriver(this.world, slug); }

  /** The seeded addresses have no street line; delivery needs one that opens. */
  async saveHome(who: Linked): Promise<void> {
    const deps = this.world.commerce;
    const userId = await this.userId(who);
    await this.world.db.owner.query("UPDATE addresses SET archived_at = now() WHERE user_id = $1", [userId]);
    const placed = await placeAddress(mockAddressGeocoder().geocodeAddress, { line1: "100 Queen's Park", line2: null, city: "Toronto", province: "ON", postal_code: "M5S 1A1", notes: null });
    if (!(await saveAddress(deps, userId, { ...placed, label: "Home" }))) throw new Error("scene: address not saved");
  }
}
