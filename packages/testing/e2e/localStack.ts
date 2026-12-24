// The e2e stack runs on the real clock with the product's own limits on: a store that misses orders pauses itself, and an
// email gets five codes an hour. Four projects share the same store and staff, and a full run outlasts both windows, so
// every spec file starts from here. Local and CI databases only: refuses any DATABASE_URL that is not on localhost.
import pg from "pg";

export const E2E_STORE_ID = "00000000-0000-7000-8000-000000000101"; // Boba Lab King St (dev seed)

export const OWN_DRIVER_SLUG = "pho-linh-spadina"; // delivers with its own drivers (dev seed)
/** Orders that other files or a broken-off run left in the kitchen: a food-safety stop rightly waits for each of them. */
export const finishLeftovers = (slug: string) => onLocalDb(async (client) => {
  const mine = "store_id = (SELECT id FROM stores WHERE slug = $1) AND payment_status = 'CAPTURED' AND fulfillment_status IN ('ACCEPTED', 'PREPARING', 'READY')";
  for (const [type, status, event] of [["PICKUP", "COMPLETED", "order.completed"], ["DELIVERY", "DELIVERED", "order.delivered"]] as const) {
    await client.query( // with the order's event, as freshStack does (INV-7)
      `WITH was AS (SELECT id, fulfillment_status AS was FROM orders WHERE ${mine} AND fulfillment_type = '${type}'),
            done AS (UPDATE orders SET fulfillment_status = '${status}', completed_at = now(), version = version + 1 WHERE ${mine} AND fulfillment_type = '${type}' RETURNING id)
       INSERT INTO order_events (order_id, type, dimension, from_status, to_status, actor_kind) SELECT id, '${event}', 'FULFILLMENT', was, '${status}', 'SYSTEM' FROM done JOIN was USING (id)`, [slug]);
  }
});
/** Provinces and cities as the dev seed leaves them: Ontario and Quebec open, nothing else touched. */
export const freshPlaces = () => onLocalDb(async (client) => {
  await client.query("DELETE FROM service_areas WHERE city_key <> ''");
  await client.query("UPDATE service_areas SET status = 'CLOSED', city_rule = 'ALL', checklist = '{}', version = version + 1 WHERE province = 'PE'");
});

async function onLocalDb(work: (client: pg.Client) => Promise<void>): Promise<void> {
  const url = process.env["DATABASE_URL"] ?? "postgres://maple:maple@localhost:54320/maple";
  const host = new URL(url).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") throw new Error("e2e setup only runs against a local database");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try { await work(client); } finally { await client.end(); }
}

/** A driver ready to work, without the text-message steps (ownDriver.e2e.ts walks through those). freshStack retires it. */
export const addReadyDriver = () => onLocalDb(async (client) => {
  await client.query(
    `INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, status, invited_by, verified_at)
     SELECT gen_random_uuid(), s.id, 'Sam Ready', '\\x00', '\\x00', 'ACTIVE', m.user_id, now() FROM stores s JOIN merchant_members m ON m.merchant_id = s.merchant_id AND m.role = 'OWNER' WHERE s.slug = $1
     ON CONFLICT (store_id, phone_hash) DO UPDATE SET status = 'ACTIVE', deactivated_at = NULL`, [OWN_DRIVER_SLUG]);
});

/** The seeded owner has one store; the all-stores board needs two. Closing it again hides it everywhere. */
export const secondStore = (open: boolean) => onLocalDb(async (client) => {
  await client.query(
    `INSERT INTO stores (id, merchant_id, slug, name, phone_e164, address_line1, city, province, postal_code, location, status)
     SELECT '00000000-0000-7000-8000-0000000001e2', merchant_id, 'boba-lab-e2e', 'Boba Lab Test Two', phone_e164, address_line1, city, province, postal_code, location, 'DRAFT' FROM stores WHERE id = $1
     ON CONFLICT (id) DO UPDATE SET status = $2, version = stores.version + 1`, [E2E_STORE_ID, open ? "DRAFT" : "RETIRED"]);
});

/** What the courier company's refusal leaves behind: its attempt failed and nobody is coming. */
export const loseCourier = (orderId: string) => onLocalDb(async (client) => {
  // The worker asks for a courier a moment after the order is accepted; losing one before that would find nothing.
  const lose = async () => (await client.query("UPDATE deliveries SET status = 'FAILED', version = version + 1 WHERE order_id = $1 AND status = 'REQUESTED'", [orderId])).rowCount;
  const until = Date.now() + 20_000;
  while (!(await lose())) {
    if (Date.now() > until) throw new Error("no courier was ever requested");
    await new Promise((r) => { setTimeout(r, 250); });
  }
  await client.query(
    `INSERT INTO order_exceptions (id, order_id, store_id, type, severity, status, sla_due_at)
     SELECT gen_random_uuid(), id, store_id, 'DELIVERY_NO_COURIER', 'P1', 'OPEN', now() + interval '10 minutes' FROM orders WHERE id = $1`, [orderId]);
  await client.query("UPDATE orders SET exception_status = 'OPEN', version = version + 1 WHERE id = $1", [orderId]);
});

/** What the courier service would report: who carries it, where they are and when they arrive. */
export const courierNow = (orderId: string, status: "ASSIGNED" | "AT_PICKUP", name: string, pickupInMin: number) => onLocalDb(async (client) => {
  const { rowCount } = await client.query(
    `UPDATE deliveries SET status = $2, courier_first_name = $3, pickup_eta = now() + make_interval(mins => $4), polled_at = now(), version = version + 1
      WHERE order_id = $1 AND status IN ('REQUESTED', 'ASSIGNED')`, [orderId, status, name, pickupInMin]);
  if (rowCount !== 1) throw new Error("no courier was requested yet");
});

/** What the bank's dispute leaves behind once it is recorded (disputes.int.test.ts covers the way there). */
export const disputeOrder = (orderId: string) => onLocalDb(async (client) => {
  await client.query(
    `INSERT INTO disputes (id, payment_id, order_id, stripe_dispute_id, reason, amount_cents, status, evidence_due_by)
     SELECT gen_random_uuid(), id, order_id, 'dp_e2e_' || order_id, 'fraudulent', amount_captured_cents, 'needs_response', now() + interval '9 days' FROM payments WHERE order_id = $1`, [orderId]);
});

/** What the reset button does, for a person no other test signs in: they set up their second step again. */
export const forgetStaffSignIn = (email: string) => onLocalDb(async (client) => {
  await client.query("DELETE FROM passkeys WHERE scope = 'STAFF' AND user_id = (SELECT id FROM users WHERE email = $1)", [email]);
  await client.query("UPDATE admin_totp SET confirmed_at = NULL, last_step = 0 WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);
});

/** Whether new restaurants can sign up (the switch staff use, without a console visit). */
export const restaurantSignUps = (open: boolean) => onLocalDb(async (client) => {
  await client.query("UPDATE capabilities SET enabled = $1 WHERE key = 'signup.merchants' AND scope_kind = 'GLOBAL'", [open]);
});

export async function freshStack(): Promise<void> {
  await onLocalDb(async (client) => {
    // An extra all-day window per weekday (the seeded 10:00–22:00 rows stay); idempotent across runs.
    await client.query(
      `INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) SELECT $1, d, '00:00', '00:00' FROM generate_series(1, 7) AS d
       ON CONFLICT (store_id, weekday, opens_at, service) DO UPDATE SET closes_at = EXCLUDED.closes_at`, [E2E_STORE_ID]);
    await client.query(
      `INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) SELECT s.id, d, '00:00', '00:00' FROM generate_series(1, 7) AS d, stores s WHERE s.slug = $1
       ON CONFLICT (store_id, weekday, opens_at, service) DO UPDATE SET closes_at = EXCLUDED.closes_at`, [OWN_DRIVER_SLUG]);
    await client.query("UPDATE stores SET status = 'LIVE', paused_until = NULL, version = version + 1 WHERE slug = $1 AND status = 'PAUSED'", [OWN_DRIVER_SLUG]);
    // Drivers earlier runs added: a store can have 50.
    await client.query("UPDATE store_drivers SET status = 'DEACTIVATED', deactivated_at = now() WHERE display_name LIKE 'Sam %' AND status <> 'DEACTIVATED' AND store_id = (SELECT id FROM stores WHERE slug = $1)", [OWN_DRIVER_SLUG]);
    // Test orders nobody accepts pause the store after a while, as designed; each file starts open.
    await client.query("UPDATE stores SET status = 'LIVE', paused_until = NULL, version = version + 1 WHERE id = $1 AND status = 'PAUSED'", [E2E_STORE_ID]);
    // A day of runs leaves more open orders than a board shows. Older ones are closed the way the product closes them.
    const old = "store_id = $1 AND placed_at < now() - interval '40 minutes'";
    // Both write the order's event too, or the money and state checks (INV-7) would report every one of them.
    const event = (type: string, to: string) => `INSERT INTO order_events (order_id, type, dimension, from_status, to_status, actor_kind) SELECT id, '${type}', 'FULFILLMENT', was, '${to}', 'SYSTEM' FROM`;
    await client.query(`WITH was AS (SELECT id, fulfillment_status AS was FROM orders WHERE ${old}), done AS (UPDATE orders SET fulfillment_status = 'COMPLETED', completed_at = now(), version = version + 1 WHERE ${old} AND fulfillment_type = 'PICKUP' AND payment_status = 'CAPTURED' AND fulfillment_status IN ('ACCEPTED', 'PREPARING', 'READY') RETURNING id)
       ${event("order.completed", "COMPLETED")} done JOIN was USING (id)`, [E2E_STORE_ID]);
    await client.query(
      `WITH gone AS (UPDATE orders SET fulfillment_status = 'EXPIRED', version = version + 1 WHERE ${old} AND fulfillment_status = 'PLACED' RETURNING id, 'PLACED' AS was),
            noted AS (${event("order.expired", "EXPIRED")} gone)
       INSERT INTO outbox (topic, aggregate_id, effect_key, payload) SELECT 'payment.void', id, 'void:' || id, jsonb_build_object('order_id', id, 'reason', 'ACCEPT_TIMEOUT') FROM gone ON CONFLICT (effect_key) DO NOTHING`, [E2E_STORE_ID]);
    // Orders left by earlier files would expire mid-test and pause it again: they get another hour.
    await client.query("UPDATE orders SET accept_deadline_at = now() + interval '1 hour', version = version + 1 WHERE store_id = $1 AND fulfillment_status = 'PLACED'", [E2E_STORE_ID]);
    await client.query(
      `UPDATE outbox SET available_at = now() + interval '1 hour' WHERE topic = 'order.deadline_timer' AND status = 'PENDING'
         AND aggregate_id IN (SELECT id FROM orders WHERE store_id = $1)`, [E2E_STORE_ID]);
    // Four projects sign the same few seeded people in; the hourly code limit would stop the third project.
    await client.query("DELETE FROM auth_challenges WHERE created_at > now() - interval '1 hour'");
    // The add-address test saves one per project and run; a person can keep 20.
    await client.query("DELETE FROM addresses a USING users u WHERE u.id = a.user_id AND u.email = 'bob@test.maple' AND NOT EXISTS (SELECT 1 FROM carts c WHERE c.address_id = a.id)");
    // Passkeys live in the test browser, which is gone; the staff member and the owner start without one.
    await client.query("DELETE FROM passkeys WHERE user_id IN (SELECT id FROM users WHERE email IN ('ops@test.maple', 'admin@test.maple', 'support@test.maple', 'owner@chatime.test'))");
    await client.query("DELETE FROM waitlist_entries");
    // The place the "paused" page is checked on. Databases seeded earlier gave it a pause that ends by itself.
    await client.query("UPDATE stores SET status = 'PAUSED', pause_reason = 'MANUAL', paused_until = NULL, version = version + 1 WHERE slug = 'paused-poutine' AND status = 'LIVE'");
    // Stores the food-safety tests stopped; a real reinstatement needs checks a seeded store can't pass.
    await client.query("DELETE FROM safety_order_reviews");
    await client.query("DELETE FROM safety_incidents");
    await client.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, version = version + 1 WHERE status = 'SUSPENDED' AND pause_reason = 'FOOD_SAFETY'");
  });
}
