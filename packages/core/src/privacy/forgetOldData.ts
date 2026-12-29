// Worker: forgets personal details when their time is up (01 §7, PRIV-003). The order itself stays for tax: what was bought, what it
// cost, the city and postal code. Each step takes a bounded number of rows, so the first run on an old table does not hold it up.
import type { Clock } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool } from "pg";
import { openDropoff, sealDropoff } from "../fulfillment/index.ts";
import type { SweepReport } from "../payments/index.ts";

export const ADDRESS_DAYS = 90;
export const COURIER_LOCATION_DAYS = 30;
export const GUEST_CART_DAYS = 7;
const SIGN_IN_CODE_DAYS = 30;
const BATCH = 500;

export interface ForgetDeps { readonly pool: Pool; readonly clock: Clock; readonly logger: Logger; readonly piiKey: Uint8Array }

/** Street, unit, exact point and notes go; the city and postal code stay, with a point too coarse to find a door. */
async function maskAddresses(deps: ForgetDeps, before: Date): Promise<{ changed: number; failed: number }> {
  const { rows } = await deps.pool.query<{ id: string; sealed: Buffer }>(
    `SELECT q.id, q.address_snapshot_enc AS sealed FROM quotes q WHERE q.address_snapshot_enc IS NOT NULL AND q.address_masked_at IS NULL AND q.created_at < $1
       AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.quote_id = q.id AND o.fulfillment_status IN ('PLACED','ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY'))
     ORDER BY md5(q.id::text || $3) LIMIT $2`, // another order every hour: addresses that can't be opened never stand in front of the rest
    [before, BATCH, deps.clock.now().toISOString().slice(0, 13)]);
  let changed = 0;
  let failed = 0;
  for (const q of rows) {
    try {
      const d = openDropoff(deps.piiKey, q.sealed);
      const masked = sealDropoff(deps.piiKey, { ...d, line1: "—", line2: null, notes: null, lat: Math.round(d.lat * 10) / 10, lng: Math.round(d.lng * 10) / 10 });
      await deps.pool.query("UPDATE quotes SET address_snapshot_enc = $2, address_masked_at = $3 WHERE id = $1 AND address_masked_at IS NULL", [q.id, masked, deps.clock.now()]);
      changed++;
    } catch (err) {
      failed++;
      deps.logger.error("privacy.mask_failed", { quote_id: q.id, err });
    }
  }
  return { changed, failed };
}

export async function forgetOldData(deps: ForgetDeps): Promise<SweepReport> {
  const before = (days: number) => new Date(deps.clock.now().getTime() - days * 86_400_000);
  const run = async (sql: string, days: number) => (await deps.pool.query(sql, [before(days), BATCH])).rowCount ?? 0;
  const masked = await maskAddresses(deps, before(ADDRESS_DAYS));
  const rest = [
    await run(`UPDATE delivery_quotes SET address_snapshot_enc = NULL, address_hash = NULL WHERE id IN (
                 SELECT id FROM delivery_quotes WHERE address_snapshot_enc IS NOT NULL AND created_at < $1 ORDER BY created_at LIMIT $2)`, ADDRESS_DAYS),
    await run(`UPDATE carts SET delivery_address_draft_enc = NULL, notes_for_kitchen = NULL WHERE id IN (
                 SELECT id FROM carts WHERE status IN ('CONVERTED','EXPIRED','ABANDONED') AND updated_at < $1 AND (delivery_address_draft_enc IS NOT NULL OR notes_for_kitchen IS NOT NULL) LIMIT $2)`, ADDRESS_DAYS),
    await run(`UPDATE deliveries SET courier_location = NULL, courier_location_at = NULL, version = version + 1 WHERE id IN (
                 SELECT id FROM deliveries WHERE courier_location IS NOT NULL AND courier_location_at < $1 LIMIT $2)`, COURIER_LOCATION_DAYS),
    // A guest's cart that never became an order. One with a price stays, because prices are never deleted, but it forgets its words.
    await run(`DELETE FROM carts WHERE id IN (
                 SELECT c.id FROM carts c WHERE c.status IN ('EXPIRED','ABANDONED') AND c.user_id IS NULL AND c.updated_at < $1
                    AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.cart_id = c.id) AND NOT EXISTS (SELECT 1 FROM delivery_quotes d WHERE d.cart_id = c.id)
                    AND NOT EXISTS (SELECT 1 FROM group_carts g WHERE g.cart_id = c.id) ORDER BY c.updated_at LIMIT $2)`, GUEST_CART_DAYS),
    await run(`UPDATE carts SET delivery_address_draft_enc = NULL, notes_for_kitchen = NULL WHERE id IN (
                 SELECT id FROM carts WHERE status IN ('EXPIRED','ABANDONED') AND user_id IS NULL AND updated_at < $1 AND (delivery_address_draft_enc IS NOT NULL OR notes_for_kitchen IS NOT NULL) LIMIT $2)`, GUEST_CART_DAYS),
    await run("DELETE FROM auth_challenges WHERE id IN (SELECT id FROM auth_challenges WHERE created_at < $1 LIMIT $2)", SIGN_IN_CODE_DAYS),
  ].reduce((a, b) => a + b, 0);
  return { checked: masked.changed + masked.failed + rest, changed: masked.changed + rest, failed: masked.failed };
}
