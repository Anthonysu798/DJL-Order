// How a store delivers, as rows: one radius zone per way of delivering (05 §3.1). Setup and Settings write it the same way.
import { AppError, type DeliveryTerms } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";

const fieldError = (path: string, message: string) => new AppError("VALIDATION_FAILED", message, { fields: [{ path, code: "required" }] });
const usesCouriers = (d: DeliveryTerms) => d.mode === "MAPLE_COURIERS" || d.mode === "BOTH";
const usesOwnDrivers = (d: DeliveryTerms) => d.mode === "OWN_DRIVERS" || d.mode === "BOTH";

export function checkDeliveryTerms(d: DeliveryTerms): void {
  if (d.mode !== "OFF" && d.radius_m === null) throw fieldError("delivery.radius_m", "Pick how far you deliver");
  if (!usesOwnDrivers(d)) return;
  if (d.own_driver_fee_cents === null) throw fieldError("delivery.own_driver_fee_cents", "Set your delivery fee");
  if (d.own_driver_eta_minutes === null) throw fieldError("delivery.own_driver_eta_minutes", "Set your delivery time");
}

/** `stores.delivery_mode` for a choice; null keeps the last one, because the column says how, not whether. */
export const STORE_DELIVERY_MODE: Readonly<Record<DeliveryTerms["mode"], string | null>> = {
  OFF: null, MAPLE_COURIERS: "PLATFORM_COURIER_API", OWN_DRIVERS: "MERCHANT_DRIVERS", BOTH: "BOTH",
};

/** Old zones are switched off, never edited: a delivery quote already given keeps the zone it was priced from. */
export async function replaceZones(tx: PoolClient, storeId: string, d: DeliveryTerms, now: Date): Promise<void> {
  await tx.query("UPDATE delivery_zones SET active = false WHERE store_id = $1 AND active", [storeId]);
  const add = (mode: string, fee: number | null, eta: number | null) => tx.query(
    `INSERT INTO delivery_zones (id, store_id, kind, radius_m, mode, merchant_delivery_fee_cents, merchant_delivery_eta_minutes)
     VALUES ($1, $2, 'RADIUS', $3, $4, $5, $6)`, [uuidv7(now.getTime()), storeId, d.radius_m, mode, fee, eta]);
  if (usesCouriers(d)) await add("PLATFORM_COURIER_API", null, null);
  if (usesOwnDrivers(d)) await add("MERCHANT_DRIVERS", d.own_driver_fee_cents, d.own_driver_eta_minutes);
}
