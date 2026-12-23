// Weekly hours + holiday overrides, full replace with optimistic locking on the store (02 §12, 08 §3 step 4). MANAGER+.
import { AppError, type HoursBody, type StoreView } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { StoreDeps } from "./getStore.ts";
import { readStoreView } from "./storeView.ts";

function check(body: HoursBody): void {
  if (body.weekly.length === 0) throw new AppError("VALIDATION_FAILED", "Add at least one opening window", { fields: [{ path: "weekly", code: "too_small" }] });
  const seen = new Set<string>();
  for (const [i, w] of body.weekly.entries()) {
    const key = `${w.weekday}|${w.opens_at}|${w.service}`;
    if (seen.has(key)) throw new AppError("VALIDATION_FAILED", "Two windows start at the same time", { fields: [{ path: `weekly.${i}`, code: "duplicate" }] });
    seen.add(key);
  }
  for (const [i, o] of body.overrides.entries()) {
    if (!o.closed && (!o.opens_at || !o.closes_at)) {
      throw new AppError("VALIDATION_FAILED", "Special hours need an opening and closing time", { fields: [{ path: `overrides.${i}`, code: "invalid" }] });
    }
  }
}

export async function replaceHours(deps: StoreDeps, actor: MerchantActor, storeId: string, body: HoursBody): Promise<StoreView> {
  requireRole(actor, storeId, "MANAGER");
  check(body);
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    await readStoreView(tx, storeId, now);
    const bumped = await tx.query("UPDATE stores SET version = version + 1 WHERE id = $1 AND version = $2", [storeId, body.expected_version]);
    if (bumped.rowCount === 0) throw new AppError("REVISION_CONFLICT", "Hours were changed elsewhere. Reload and try again.");
    await tx.query("DELETE FROM store_hours WHERE store_id = $1", [storeId]);
    await tx.query("DELETE FROM store_hours_overrides WHERE store_id = $1", [storeId]);
    for (const w of body.weekly) {
      await tx.query("INSERT INTO store_hours (store_id, weekday, opens_at, closes_at, service) VALUES ($1, $2, $3, $4, $5)",
        [storeId, w.weekday, w.opens_at, w.closes_at, w.service]);
    }
    for (const o of body.overrides) {
      await tx.query("INSERT INTO store_hours_overrides (id, store_id, date, closed, opens_at, closes_at, note) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [uuidv7(now.getTime()), storeId, o.date, o.closed, o.closed ? null : o.opens_at, o.closed ? null : o.closes_at, o.note]);
    }
    return readStoreView(tx, storeId, now);
  });
}
