// Invariant checker (specs/12 §4, 01 §5). Read-only SQL on the system pool; each check returns the ids that break it
// (ids only — never PII). Run after every integration/e2e/chaos suite (`pnpm test:invariants`) and every 15 min by the
// worker, which logs violations as errors for on-call. It never repairs anything: a violation is a bug to investigate.
import type { ClientBase, Pool } from "pg";

export interface InvariantViolation {
  readonly id: string;
  readonly description: string;
  readonly count: number;
  readonly sample: readonly string[];
}

interface Check { id: string; description: string; sql: string }

const ACTIVE_DELIVERY = "('REQUESTED','ASSIGNED','AT_PICKUP','PICKED_UP','AT_DROPOFF','UNKNOWN')";
const CAPTURED_OK = "('ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY','DELIVERED','COMPLETED','DELIVERY_FAILED')";

// $1 = now. Every query returns one text column `id`.
const CHECKS: readonly Check[] = [
  { id: "INV-1a", description: "a cart has more than one order", sql: "SELECT cart_id::text AS id FROM orders GROUP BY cart_id HAVING count(*) > 1" },
  { id: "INV-1b", description: "a quote has more than one checkout", sql: "SELECT quote_id::text AS id FROM checkouts GROUP BY quote_id HAVING count(*) > 1" },
  { id: "INV-1c", description: "a checkout has more than one order", sql: "SELECT checkout_id::text AS id FROM orders GROUP BY checkout_id HAVING count(*) > 1" },
  { id: "INV-2", description: "refunded ≤ captured ≤ authorized is broken", sql: "SELECT order_id::text AS id FROM payments WHERE NOT (amount_refunded_cents <= amount_captured_cents AND amount_captured_cents <= amount_authorized_cents)" },
  {
    id: "INV-3", description: "a captured order is in a state that should not have been charged",
    sql: `SELECT id::text FROM orders WHERE payment_status = 'CAPTURED'
            AND NOT (fulfillment_status IN ${CAPTURED_OK} OR (fulfillment_status = 'CANCELED' AND refund_status <> 'NONE'))`,
  },
  { id: "INV-4", description: "an order is still PLACED 2 min after its accept deadline (timer health)", sql: "SELECT id::text FROM orders WHERE fulfillment_status = 'PLACED' AND accept_deadline_at < $1::timestamptz - interval '2 minutes'" },
  { id: "INV-5", description: "an order has more than one active delivery", sql: `SELECT order_id::text AS id FROM deliveries WHERE status IN ${ACTIVE_DELIVERY} GROUP BY order_id HAVING count(*) > 1` },
  {
    id: "INV-6", description: "an outbox effect is stuck > 15 min past due (pending/in flight, or UNKNOWN without an exception)",
    sql: `SELECT ob.id::text FROM outbox ob WHERE ob.available_at < $1::timestamptz - interval '15 minutes' AND (
            ob.status IN ('PENDING','IN_FLIGHT')
            OR (ob.status = 'UNKNOWN' AND NOT EXISTS (SELECT 1 FROM order_exceptions x WHERE x.details ? 'outbox_id' AND x.details->>'outbox_id' = ob.id::text)))`,
  },
  {
    id: "INV-7", description: "an order's last fulfillment event does not match its status (or it has no events)",
    sql: `SELECT o.id::text FROM orders o
          LEFT JOIN LATERAL (SELECT to_status FROM order_events e WHERE e.order_id = o.id AND e.dimension = 'FULFILLMENT' AND e.to_status IS NOT NULL ORDER BY e.id DESC LIMIT 1) last ON true
          WHERE last.to_status IS DISTINCT FROM o.fulfillment_status`,
  },
  { id: "INV-8a", description: "a quote total is not the sum of its components", sql: "SELECT id::text FROM quotes WHERE total_cents <> subtotal_cents + service_fee_cents + delivery_fee_cents + tax_cents + tip_cents - discount_cents - credit_cents" },
  { id: "INV-8b", description: "an order total is not the sum of its components", sql: "SELECT id::text FROM orders WHERE total_cents <> subtotal_cents + service_fee_cents + delivery_fee_cents + tax_cents + tip_cents - discount_cents - credit_cents" },
  { id: "INV-9", description: "an order's authorization differs from its quote total (01 §5.3)", sql: "SELECT o.id::text FROM orders o JOIN payments p ON p.order_id = o.id JOIN quotes q ON q.id = o.quote_id WHERE p.amount_authorized_cents <> q.total_cents" },
  {
    id: "INV-10", description: "pending + succeeded refunds exceed the captured amount (01 §5.5)",
    sql: `SELECT p.order_id::text AS id FROM payments p JOIN refunds r ON r.payment_id = p.id
          WHERE r.status IN ('REQUESTED','APPROVED','SUBMITTED','SUCCEEDED','UNKNOWN') GROUP BY p.order_id, p.amount_captured_cents
          HAVING sum(r.amount_cents) > p.amount_captured_cents`,
  },
  { id: "INV-11", description: "an order has a capture amount above its (possibly reduced) total", sql: "SELECT o.id::text FROM orders o JOIN payments p ON p.order_id = o.id WHERE p.amount_captured_cents > o.total_cents" },
];

/** `db` is a pool or a client (tests run it inside a rolled-back transaction to prove each check fires). */
export async function checkInvariants(db: Pool | ClientBase, now: Date): Promise<InvariantViolation[]> {
  const out: InvariantViolation[] = [];
  for (const c of CHECKS) {
    const { rows } = await db.query<{ id: string }>(`SELECT id FROM (${c.sql}) v LIMIT 51`, c.sql.includes("$1") ? [now] : []);
    if (rows.length > 0) out.push({ id: c.id, description: c.description, count: rows.length, sample: rows.slice(0, 5).map((r) => r.id) });
  }
  return out;
}

export const INVARIANT_IDS: readonly string[] = CHECKS.map((c) => c.id);
