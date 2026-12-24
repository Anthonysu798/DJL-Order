// A store that looks open but sells nothing (EC-242, EC-245): its food licence is missing or ran out, or its place is closed.
// The dashboard says so while it lasts, and the owner gets one email each time it starts. The two lines this writes to the
// audit log ("off", "on again") are what makes it one email: a store that stays off is not told twice.
import type { OrdersOff } from "@maple/contracts";
import type { ClientBase } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";

/** $1 is the moment asked about. The reviewers' test store needs neither. */
const PERMIT_OK = "(s.review_only OR store_permit_valid(s.id, 'FOOD_PREMISES', $1))";
const PLACE_OK = "(s.review_only OR place_open(s.province, s.city_key))";

export async function ordersOff(tx: Pick<ClientBase, "query">, storeId: string, now: Date): Promise<OrdersOff[]> {
  const { rows } = await tx.query<{ permit: boolean; place: boolean }>(`SELECT ${PERMIT_OK} AS permit, ${PLACE_OK} AS place FROM stores s WHERE s.id = $2`, [now, storeId]);
  const s = rows[0];
  return s ? [...(s.permit ? [] : ["FOOD_PERMIT" as const]), ...(s.place ? [] : ["AREA_CLOSED" as const])] : [];
}

const OFF = "store.orders_off";
const ON = "store.orders_on";
const TEMPLATE: Readonly<Record<OrdersOff, string>> = { FOOD_PERMIT: "store.orders_off_permit", AREA_CLOSED: "store.orders_off_area" };

interface Change { id: string; reason: OrdersOff; off: boolean }

export async function tellOrdersOff(deps: Pick<SystemPaymentsDeps, "pool" | "clock">): Promise<SweepReport> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('stores.orders_off'))"); // two workers, one email
    const { rows } = await tx.query<Change>(
      `SELECT s.id, r.reason, NOT r.ok AS off FROM stores s
         CROSS JOIN LATERAL (VALUES ('FOOD_PERMIT', ${PERMIT_OK}), ('AREA_CLOSED', ${PLACE_OK})) r(reason, ok)
         LEFT JOIN LATERAL (SELECT a.action FROM audit_log a WHERE a.target_kind = 'store' AND a.target_id = s.id::text AND a.action IN ('${OFF}', '${ON}')
           AND a.after->>'reason' = r.reason ORDER BY a.id DESC LIMIT 1) was ON true
       WHERE (s.status = 'LIVE' OR r.ok) AND r.ok = (was.action IS NOT DISTINCT FROM '${OFF}') -- "on again" is noted whatever the store's state is, or the next time would go untold
       ORDER BY s.id`, [now]);
    for (const c of rows) {
      const written = await tx.query<{ id: string }>(
        `INSERT INTO audit_log (occurred_at, actor_kind, action, target_kind, target_id, after, request_id) VALUES ($1, 'SYSTEM', $2, 'store', $3, $4, 'stores.orders_off') RETURNING id::text`,
        [now, c.off ? OFF : ON, c.id, JSON.stringify({ reason: c.reason })]);
      if (!c.off) continue;
      await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: c.id, effectKey: `orders-off:${c.id}:${written.rows[0]?.id}`, availableAt: now, payload: { template: TEMPLATE[c.reason], store_id: c.id, channel: "EMAIL" } });
    }
    return { checked: rows.length, changed: rows.filter((c) => c.off).length, failed: 0 };
  });
}
