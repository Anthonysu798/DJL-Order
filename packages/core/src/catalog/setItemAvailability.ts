// PUT /v1/merchant/stores/{id}/availability (specs/02 §4, CAT-004, AT-005; STAFF+): mark an item/option sold out or back.
import { AppError, type AvailabilityRequest, type AvailabilityResponse } from "@maple/contracts";
import { endOfServiceDay } from "@maple/domain";
import type { ClientBase } from "pg";
import type { MerchantActor } from "../access/index.ts";
import { AVAILABILITY_COLUMNS, entryToWire, type AvailabilityDbRow } from "./availabilityRows.ts";
import { inStore, type CatalogDeps, type StoreRow } from "./storeScope.ts";

/** A chosen end time may be at most this far ahead; longer than that is "indefinitely" (02 §4). */
const MAX_AHEAD_MS = 30 * 24 * 3_600_000;

/** The key must exist in the live menu, so a typo cannot silently 86 nothing. */
async function assertInLiveMenu(tx: ClientBase, store: StoreRow, kind: "ITEM" | "OPTION", stableKey: string): Promise<void> {
  const sql = kind === "ITEM"
    ? "SELECT 1 FROM menu_items WHERE menu_version_id = $1 AND stable_key = $2 LIMIT 1"
    : "SELECT 1 FROM modifier_options o JOIN modifier_groups g ON g.id = o.group_id WHERE g.menu_version_id = $1 AND o.stable_key = $2 LIMIT 1";
  const found = store.activeMenuVersionId ? (await tx.query(sql, [store.activeMenuVersionId, stableKey])).rowCount : 0;
  if (!found) throw new AppError("NOT_FOUND", "No such item or option in the live menu");
}

function untilInstant(until: Exclude<AvailabilityRequest["until"], null>, now: Date, timeZone: string): Date | null {
  if (until === "INDEFINITE") return null;
  if (until === "END_OF_DAY") return endOfServiceDay(now, timeZone); // next store-local 04:00 (CAT-004)
  const at = new Date(until);
  if (at.getTime() <= now.getTime() || at.getTime() - now.getTime() > MAX_AHEAD_MS) {
    throw new AppError("VALIDATION_FAILED", "Sold-out end time must be in the future and within 30 days", { field: "until" });
  }
  return at;
}

export async function setItemAvailability(
  deps: CatalogDeps, actor: MerchantActor, input: { readonly storeId: string; readonly request: AvailabilityRequest },
): Promise<AvailabilityResponse> {
  return inStore(deps, actor, input.storeId, "STAFF", async (tx, store) => {
    const { kind, stable_key: stableKey, until } = input.request;
    await assertInLiveMenu(tx, store, kind, stableKey);
    if (until === null) {
      await tx.query("DELETE FROM item_availability WHERE store_id = $1 AND kind = $2 AND stable_key = $3", [store.id, kind, stableKey]);
      return { entry: null };
    }
    const now = deps.clock.now();
    const { rows } = await tx.query<AvailabilityDbRow>(
      `INSERT INTO item_availability (store_id, stable_key, kind, unavailable_until, reason, set_by, set_at)
       VALUES ($1, $2, $3, $4, 'SOLD_OUT', $5, $6)
       ON CONFLICT (store_id, kind, stable_key) DO UPDATE
         SET unavailable_until = EXCLUDED.unavailable_until, reason = EXCLUDED.reason, set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at
       RETURNING ${AVAILABILITY_COLUMNS}`,
      [store.id, stableKey, kind, untilInstant(until, now, store.timezone), actor.userId, now]);
    const row = rows[0];
    if (!row) throw new AppError("INTERNAL", "Availability was not saved");
    return { entry: entryToWire(row) };
  });
}
