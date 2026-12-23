// Settings → Delivery (08 §7, MANAGER+): change how a store delivers after setup. New quotes use it at once; an order already
// placed keeps its delivery, and an unpaid quote is checked again at /pay (fulfillment/deliveryStillOffered.ts).
import { AppError, type DeliverySettings, type DeliverySettingsBody, type DeliveryTerms } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { anyCourierEnabled, merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { checkDeliveryTerms, replaceZones, STORE_DELIVERY_MODE } from "./deliveryZones.ts";
import type { StoreDeps } from "./getStore.ts";

interface Row {
  version: number; accepts_delivery: boolean; accepts_pickup: boolean; province: string; city: string;
  courier_m: number | null; own_m: number | null; own_fee: number | null; own_eta: number | null;
}

async function read(tx: PoolClient, storeId: string): Promise<Row> {
  const { rows } = await tx.query<Row>(
    `SELECT s.version, s.accepts_delivery, s.accepts_pickup, s.province, s.city,
       max(z.radius_m) FILTER (WHERE z.mode = 'PLATFORM_COURIER_API')::int AS courier_m,
       max(z.radius_m) FILTER (WHERE z.mode = 'MERCHANT_DRIVERS')::int AS own_m,
       max(z.merchant_delivery_fee_cents) FILTER (WHERE z.mode = 'MERCHANT_DRIVERS')::int AS own_fee,
       max(z.merchant_delivery_eta_minutes) FILTER (WHERE z.mode = 'MERCHANT_DRIVERS')::int AS own_eta
     FROM stores s LEFT JOIN delivery_zones z ON z.store_id = s.id AND z.active WHERE s.id = $1 GROUP BY s.id`, [storeId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Store not found");
  return rows[0];
}

function modeOf(r: Row): DeliveryTerms["mode"] {
  if (!r.accepts_delivery) return "OFF";
  if (r.courier_m !== null) return r.own_m === null ? "MAPLE_COURIERS" : "BOTH";
  return r.own_m === null ? "OFF" : "OWN_DRIVERS";
}

async function view(tx: PoolClient, storeId: string): Promise<DeliverySettings> {
  const r = await read(tx, storeId);
  const mode = modeOf(r);
  const own = mode === "OWN_DRIVERS" || mode === "BOTH";
  return {
    version: r.version, couriers_available: await anyCourierEnabled(tx, { storeId, province: r.province, city: r.city }),
    delivery: {
      mode, radius_m: mode === "OFF" ? null : Math.max(r.courier_m ?? 0, r.own_m ?? 0),
      own_driver_fee_cents: own ? r.own_fee : null, own_driver_eta_minutes: own ? r.own_eta : null,
    },
  };
}

export async function getDeliverySettings(deps: StoreDeps, actor: MerchantActor, storeId: string): Promise<DeliverySettings> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), (tx) => view(tx, storeId));
}

export async function updateDeliverySettings(deps: StoreDeps, actor: MerchantActor, storeId: string, body: DeliverySettingsBody): Promise<DeliverySettings> {
  requireRole(actor, storeId, "MANAGER");
  checkDeliveryTerms(body.delivery);
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const before = await read(tx, storeId);
    if (body.delivery.mode === "OFF" && !before.accepts_pickup) {
      throw new AppError("VALIDATION_FAILED", "Keep pickup or delivery on", { fields: [{ path: "delivery.mode", code: "no_way_to_order" }] });
    }
    const done = await tx.query(
      "UPDATE stores SET accepts_delivery = $3, delivery_mode = coalesce($4, delivery_mode), version = version + 1 WHERE id = $1 AND version = $2",
      [storeId, body.expected_version, body.delivery.mode !== "OFF", STORE_DELIVERY_MODE[body.delivery.mode]]);
    if (done.rowCount === 0) throw new AppError("REVISION_CONFLICT", "Someone else changed this store. Reload and try again.");
    await replaceZones(tx, storeId, body.delivery, now);
    return view(tx, storeId);
  });
}
