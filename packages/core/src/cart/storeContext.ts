// What a cart needs to know about its store right now: facts, schedule and the active menu with the 86 overlay
// and closed category windows applied (CART-008/009). Reads go through public RLS policies (LIVE/PAUSED stores only).
import { AppError } from "@maple/contracts";
import { isWithinWindows, type CartMenu, type HoursService, type StoreSchedule } from "@maple/domain";
import type { ClientBase } from "pg";
import { readMenuContent } from "../catalog/index.ts";

export interface StoreFacts {
  readonly id: string;
  readonly merchantId: string;
  readonly slug: string;
  readonly name: string;
  readonly status: "LIVE" | "PAUSED";
  readonly pausedUntil: Date | null;
  readonly city: string;
  /** Which city switch this store is under (09 §3.4). */
  readonly cityKey: string;
  readonly province: string;
  readonly timezone: string;
  readonly pickupInstructions: string | null;
  readonly acceptsPickup: boolean;
  readonly acceptsDelivery: boolean;
  readonly prepMinutes: number;
  readonly busyExtraMinutes: number;
  readonly acceptTimeoutSeconds: number;
  readonly minOrderCents: bigint;
  readonly maxOrderCents: bigint;
  readonly activeMenuVersionId: string;
  readonly reviewOnly: boolean;
}

interface StoreRowDb {
  id: string; merchant_id: string; slug: string; name: string; status: "LIVE" | "PAUSED"; paused_until: Date | null;
  city: string; city_key: string; province: string; timezone: string; pickup_instructions: string | null; accepts_pickup: boolean;
  accepts_delivery: boolean; prep_time_minutes: number; busy_extra_minutes: number; busy_until: Date | null;
  accept_timeout_seconds: number; min_order_cents: string; max_order_cents: string; active_menu_version_id: string | null; review_only: boolean;
}

const STORE_COLUMNS = `id, merchant_id, slug, name, status, paused_until, city, city_key, province, timezone, pickup_instructions, accepts_pickup,
  accepts_delivery, prep_time_minutes, busy_extra_minutes, busy_until, accept_timeout_seconds, min_order_cents, max_order_cents,
  active_menu_version_id, review_only`;

function toFacts(r: StoreRowDb, now: Date): StoreFacts {
  if (!r.active_menu_version_id) throw new AppError("NOT_FOUND", "Store not found");
  const busy = r.busy_until === null || r.busy_until > now ? r.busy_extra_minutes : 0;
  return {
    id: r.id, merchantId: r.merchant_id, slug: r.slug, name: r.name, status: r.status, pausedUntil: r.paused_until, city: r.city, cityKey: r.city_key,
    province: r.province, timezone: r.timezone, pickupInstructions: r.pickup_instructions, acceptsPickup: r.accepts_pickup,
    acceptsDelivery: r.accepts_delivery, prepMinutes: r.prep_time_minutes, busyExtraMinutes: busy, acceptTimeoutSeconds: r.accept_timeout_seconds,
    minOrderCents: BigInt(r.min_order_cents), maxOrderCents: BigInt(r.max_order_cents), activeMenuVersionId: r.active_menu_version_id,
    reviewOnly: r.review_only,
  };
}

/** Test stores and real ones never mix: a reviewer (users.review_mode) starts carts only at test stores, everyone else
 *  only at real ones. ANY is for a cart that already exists, whose store was checked when it was made. */
export type StoreAudience = "PUBLIC" | "REVIEWER" | "ANY";

/** By slug or id; stores that are not LIVE/PAUSED, have no menu, or are not for this audience are NOT_FOUND. */
export async function loadStore(tx: ClientBase, by: { slug: string } | { id: string }, now: Date, audience: StoreAudience): Promise<StoreFacts> {
  const [col, val] = "slug" in by ? ["slug", by.slug] : ["id", by.id];
  const { rows } = await tx.query<StoreRowDb>(
    `SELECT ${STORE_COLUMNS} FROM stores WHERE ${col} = $1 AND status IN ('LIVE', 'PAUSED')`, [val]);
  const row = rows[0];
  if (!row || (audience !== "ANY" && row.review_only !== (audience === "REVIEWER"))) throw new AppError("NOT_FOUND", "Store not found");
  return toFacts(row, now);
}

/** To sell from a cart that exists: a restaurant that left the site since (EC-243) isn't taking orders, which is not the
 *  same as "no such cart". */
export async function loadSellingStore(tx: ClientBase, cart: { readonly storeId: string }, now: Date): Promise<StoreFacts> {
  try {
    return await loadStore(tx, { id: cart.storeId }, now, "ANY");
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") throw new AppError("STORE_PAUSED", "This restaurant has paused online orders");
    throw error;
  }
}

/** What a page shows of the restaurant. Says nothing about whether it sells. */
export interface CartStore {
  readonly name: string; readonly slug: string; readonly timezone: string; readonly pickupInstructions: string | null;
  readonly legalName: string; readonly address: string;
}

/** The restaurant of a cart the caller holds, whatever its state is now (0056). */
export async function loadCartStore(tx: ClientBase, cartId: string): Promise<CartStore> {
  const { rows } = await tx.query<{
    name: string; slug: string; timezone: string; pickup_instructions: string | null; address_line1: string; city: string; province: string; postal_code: string; legal_name: string;
  }>("SELECT * FROM cart_store($1)", [cartId]);
  const r = rows[0];
  if (!r) throw new AppError("NOT_FOUND", "Cart not found");
  return {
    name: r.name, slug: r.slug, timezone: r.timezone, pickupInstructions: r.pickup_instructions, legalName: r.legal_name,
    address: `${r.address_line1}, ${r.city}, ${r.province} ${r.postal_code}`,
  };
}

export async function loadStoreSchedule(tx: ClientBase, storeId: string, timeZone: string): Promise<StoreSchedule> {
  const weekly = await tx.query<{ weekday: number; opens_at: string; closes_at: string; service: HoursService }>(
    "SELECT weekday, to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at, service FROM store_hours WHERE store_id = $1",
    [storeId]);
  const overrides = await tx.query<{ date: string; closed: boolean; opens_at: string | null; closes_at: string | null }>(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, closed, to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at
     FROM store_hours_overrides WHERE store_id = $1`, [storeId]);
  return {
    timeZone,
    weekly: weekly.rows.map((r) => ({ weekday: r.weekday, opensAt: r.opens_at, closesAt: r.closes_at, service: r.service })),
    overrides: overrides.rows.map((r) => ({ date: r.date, closed: r.closed, opensAt: r.opens_at, closesAt: r.closes_at })),
  };
}

export interface MenuContext {
  readonly menu: CartMenu;
  /** stable_key → menu_items.id in the active version (cart_items.menu_item_id). */
  readonly itemIds: ReadonlyMap<string, string>;
}

export async function loadCartMenu(tx: ClientBase, store: Pick<StoreFacts, "id" | "activeMenuVersionId" | "timezone">, now: Date): Promise<MenuContext> {
  const content = await readMenuContent(tx, store.activeMenuVersionId);
  const overlay = await tx.query<{ kind: "ITEM" | "OPTION"; stable_key: string }>(
    "SELECT kind, stable_key FROM item_availability WHERE store_id = $1 AND (unavailable_until IS NULL OR unavailable_until > $2)",
    [store.id, now]);
  const ids = await tx.query<{ id: string; stable_key: string }>("SELECT id, stable_key FROM menu_items WHERE menu_version_id = $1",
    [store.activeMenuVersionId]);
  const closedCategories = new Set(content.categories.filter((c) => !isWithinWindows(c.availableWindows, now, store.timezone)).map((c) => c.key));
  const unavailableItems = new Set(overlay.rows.filter((r) => r.kind === "ITEM").map((r) => r.stable_key));
  for (const item of content.items) if (closedCategories.has(item.categoryKey)) unavailableItems.add(item.stableKey);
  return {
    menu: { content, unavailableItems, unavailableOptions: new Set(overlay.rows.filter((r) => r.kind === "OPTION").map((r) => r.stable_key)) },
    itemIds: new Map(ids.rows.map((r) => [r.stable_key, r.id])),
  };
}
