// group.names (10 §8): first names friends typed are forgotten 30 days after their cart ended. Names on an order that was
// placed stay with the order's own items, like every other line of it.
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

export const GROUP_NAMES_KEPT_DAYS = 30;

export async function sweepGroupNames(deps: Pick<SystemPaymentsDeps, "pool" | "clock">, limit = 200): Promise<SweepReport> {
  const before = new Date(deps.clock.now().getTime() - GROUP_NAMES_KEPT_DAYS * 86_400_000);
  return inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      `SELECT c.id FROM group_carts g JOIN carts c ON c.id = g.cart_id
        WHERE g.organizer_name <> 'Deleted' AND g.closes_at < $1 AND c.expires_at < $1 AND c.status <> 'LOCKED' ORDER BY g.closes_at LIMIT $2 FOR UPDATE OF c SKIP LOCKED`, [before, limit]);
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return { checked: 0, changed: 0, failed: 0 };
    await tx.query("UPDATE group_members SET name = 'Deleted', removed_at = COALESCE(removed_at, $2) WHERE cart_id = ANY ($1::uuid[])", [ids, deps.clock.now()]);
    await tx.query("UPDATE group_carts SET organizer_name = 'Deleted', join_key_hash = NULL, version = version + 1 WHERE cart_id = ANY ($1::uuid[])", [ids]);
    await tx.query("UPDATE cart_items SET for_person = NULL WHERE cart_id = ANY ($1::uuid[]) AND for_person IS NOT NULL", [ids]);
    return { checked: ids.length, changed: ids.length, failed: 0 };
  });
}
