// Seed merchants and stores (specs/12 §2). Fictional businesses; .test emails; 555-01xx phone numbers.
import type { ClientBase } from "pg";
import { writeSeedMenu, type SeedMenu } from "./menuWriter.ts";
import { seedId } from "./seedIds.ts";

export interface SeedMerchant { id: string; legalName: string; name: string; gst: string | null; email: string; phone: string; status?: string }
export interface SeedHours { weekdays?: number[]; opens: string; closes: string }
export interface SeedZone { mode: "PLATFORM_COURIER_API" | "MERCHANT_DRIVERS"; radiusM: number; feeCents?: number; etaMinutes?: number }

export interface SeedStore {
  /** Ids derive from this block: store = base+1, menu = base+2, zones base+5.., menu rows from base+100. */
  base: number;
  merchant: SeedMerchant;
  slug: string; name: string; description?: string;
  phone: string; address: string; city: string; province: string; postal: string; lng: number; lat: number;
  cuisines: string[]; priceLevel: number;
  status: "DRAFT" | "READY_FOR_REVIEW" | "LIVE" | "PAUSED";
  pause?: { reason: string; minutes: number | null };
  pickup?: boolean; delivery?: boolean; deliveryMode?: "PLATFORM_COURIER_API" | "MERCHANT_DRIVERS" | "BOTH";
  orderSource?: "DIRECT" | "POS"; minOrderCents?: number; maxOrderCents?: number; prepMinutes?: number;
  reviewOnly?: boolean; autoAccept?: boolean;
  hours: SeedHours[]; zones?: SeedZone[]; menu: SeedMenu;
}

export const storeIds = (base: number) => ({ store: seedId(base + 1), menu: seedId(base + 2) });

export async function seedMerchant(c: ClientBase, m: SeedMerchant, members: Array<[userId: string, role: string]> = []): Promise<void> {
  await c.query(
    `INSERT INTO merchants (id, legal_name, operating_name, gst_hst_number, contact_email, contact_phone_e164, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
    [m.id, m.legalName, m.name, m.gst, m.email, m.phone, m.status ?? "ACTIVE"]);
  for (const [user, role] of members) {
    await c.query("INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [m.id, user, role]);
  }
}

/**
 * Dev/test connected account on the mock payments adapter (decision "Mock now, keys later"): ids `acct_mock_seed_*` are
 * active in MockPaymentsAdapter and never collide with the sequential ids it creates. Never a real Stripe account.
 */
export async function seedPaymentsAccount(c: ClientBase, merchantId: string, n: number): Promise<void> {
  await c.query(
    `INSERT INTO stripe_accounts (merchant_id, account_id, provider, livemode, card_payments_status, readiness_checked_at)
     VALUES ($1, $2, 'mock', false, 'active', now()) ON CONFLICT (merchant_id) DO NOTHING`,
    [merchantId, `acct_mock_seed_${String(n).padStart(6, "0")}`]);
}

export async function seedStore(c: ClientBase, s: SeedStore): Promise<void> {
  const ids = storeIds(s.base);
  await seedMerchant(c, s.merchant);
  if (s.status === "LIVE" || s.status === "PAUSED") await seedPaymentsAccount(c, s.merchant.id, s.base);
  const created = await c.query(
    `INSERT INTO stores (id, merchant_id, slug, name, description, phone_e164, address_line1, city, province, postal_code, location,
       cuisine_tags, price_level, status, accepts_pickup, accepts_delivery, delivery_mode, order_source, min_order_cents,
       max_order_cents, prep_time_minutes, review_only, auto_accept)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, ST_SetSRID(ST_MakePoint($11, $12), 4326)::geography,
       $13, $14, 'DRAFT', $15, $16, $17, $18, $19, $20, $21, $22, $23)
     ON CONFLICT (id) DO NOTHING`,
    [ids.store, s.merchant.id, s.slug, s.name, s.description ?? null, s.phone, s.address, s.city, s.province, s.postal, s.lng, s.lat,
      s.cuisines, s.priceLevel, s.pickup ?? true, s.delivery ?? false, s.deliveryMode ?? "PLATFORM_COURIER_API", s.orderSource ?? "DIRECT",
      s.minOrderCents ?? 0, s.maxOrderCents ?? 50000, s.prepMinutes ?? 15, s.reviewOnly ?? false, s.autoAccept ?? false]);
  if (created.rowCount === 0) return; // already seeded
  for (const h of s.hours) {
    for (const weekday of h.weekdays ?? [1, 2, 3, 4, 5, 6, 7]) {
      await c.query("INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) VALUES ($1, $2, $3, $4)", [ids.store, weekday, h.opens, h.closes]);
    }
  }
  for (const [i, z] of (s.zones ?? []).entries()) {
    await c.query(
      `INSERT INTO delivery_zones (id, store_id, kind, mode, radius_m, merchant_delivery_fee_cents, merchant_delivery_eta_minutes)
       VALUES ($1, $2, 'RADIUS', $3, $4, $5, $6)`, [seedId(s.base + 5 + i), ids.store, z.mode, z.radiusM, z.feeCents ?? null, z.etaMinutes ?? null]);
  }
  await writeSeedMenu(c, ids.store, ids.menu, s.base + 100, s.menu);
  await c.query(
    `UPDATE stores SET active_menu_version_id = $2, status = $3, pause_reason = $4,
       paused_until = CASE WHEN $5::int IS NULL THEN NULL ELSE now() + make_interval(mins => $5::int) END,
       live_at = CASE WHEN $3 IN ('LIVE', 'PAUSED') THEN now() END, version = version + 1
     WHERE id = $1`, [ids.store, ids.menu, s.status, s.pause?.reason ?? null, s.pause?.minutes ?? null]);
}
