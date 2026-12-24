// Writes the order snapshot (01 §3: orders, order_items, payments) from an authorized checkout. The quote body is the
// authority for every amount; nothing here prices or recomputes (AGENTS §5 Money).
import type { CardUsed } from "@maple/adapters";
import { HOUR_MS, type QuoteBody } from "@maple/domain";
import type { PoolClient } from "pg";
import { newPickupCode, newShortCode } from "./orderCodes.ts";
import { posRouteFor } from "./posRoute.ts";

/** Used when the provider doesn't say when the hold ends. Online card holds last 7 days; the margin keeps a late capture safe. */
const CAPTURE_WINDOW_MS = 6 * 24 * HOUR_MS;

export interface OrderSnapshotInput {
  readonly orderId: string;
  readonly paymentId: string;
  readonly userId: string;
  readonly store: { readonly id: string; readonly merchantId: string; readonly acceptTimeoutSeconds: number };
  readonly checkoutId: string;
  readonly cartId: string;
  readonly channel: string;
  readonly kitchenNote: string | null;
  readonly quoteId: string;
  readonly quote: QuoteBody;
  readonly pickupName: string;
  readonly phoneMasked: string | null;
  readonly livemode: boolean;
  readonly pi: { readonly id: string; readonly accountId: string; readonly amountCents: number; readonly captureBefore: Date | null; readonly card: CardUsed | null };
  readonly now: Date;
}

/** S3: what the menu said about each option when the order was placed. Null, not an empty list, when it said nothing. */
async function optionAllergens(tx: PoolClient, menuVersionId: string): Promise<ReadonlyMap<string, readonly string[] | null>> {
  const { rows } = await tx.query<{ key: string; allergens: string[] | null }>(
    `SELECT g.stable_key || '/' || o.stable_key AS key, o.allergens_declared AS allergens
       FROM modifier_options o JOIN modifier_groups g ON g.id = o.group_id WHERE g.menu_version_id = $1`, [menuVersionId]);
  return new Map(rows.map((r) => [r.key, r.allergens]));
}

export async function insertOrderSnapshot(tx: PoolClient, o: OrderSnapshotInput): Promise<{ acceptDeadlineAt: Date }> {
  const q = o.quote;
  // S7: locked, so a change of the cutlery answer comes either before this order or is refused.
  const cart = await tx.query<{ cutlery: boolean }>("SELECT cutlery FROM carts WHERE id = $1 FOR UPDATE", [o.cartId]);
  const acceptDeadlineAt = new Date(o.now.getTime() + o.store.acceptTimeoutSeconds * 1000);
  const posConnectionId = await posRouteFor(tx, o.store.id, q.lines.flatMap((l) => [l.item_key, ...l.options.map((op) => op.option_key)]));
  await tx.query(
    `INSERT INTO orders (id, short_code, store_id, merchant_id, user_id, checkout_id, quote_id, cart_id, channel, fulfillment_type,
       subtotal_cents, service_fee_cents, delivery_fee_cents, tax_cents, tip_cents, discount_cents, total_cents,
       placed_at, accept_deadline_at, promised_ready_at, pickup_code, kitchen_notes, customer_name_for_pickup, customer_phone_masked, livemode,
       delivery_mode, promised_dropoff_at, cutlery, terms_version, pos_connection_id, credit_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25,
       (SELECT mode FROM delivery_quotes WHERE id = $26),
       $20::timestamptz + (SELECT make_interval(secs => COALESCE(pickup_to_dropoff_seconds, 0)) FROM delivery_quotes WHERE id = $26),
       $27, (SELECT terms_version FROM checkouts WHERE id = $6), $28, $29)`,
    [o.orderId, newShortCode(), o.store.id, o.store.merchantId, o.userId, o.checkoutId, o.quoteId, o.cartId, o.channel, q.fulfillment,
      q.subtotal_cents, q.service_fee_cents, q.delivery_fee_cents, q.tax_cents, q.tip_cents, q.discount_cents, q.total_cents,
      o.now, acceptDeadlineAt, q.estimated_ready_at, q.fulfillment === "PICKUP" ? newPickupCode() : null, o.kitchenNote,
      o.pickupName, o.phoneMasked, o.livemode, q.delivery_quote_id, cart.rows[0]?.cutlery ?? false, posConnectionId, q.credit_cents ?? 0]);
  const ids = await tx.query<{ id: string; stable_key: string }>(
    "SELECT id, stable_key FROM menu_items WHERE menu_version_id = $1", [q.menu_version_id]);
  const itemId = new Map(ids.rows.map((r) => [r.stable_key, r.id]));
  const allergens = await optionAllergens(tx, q.menu_version_id);
  for (const line of q.lines) {
    const options = line.options.map((op) => ({ name: op.name, group_key: op.group_key, stable_key: op.option_key, quantity: op.qty, price_delta_cents: op.price_delta_cents, allergens: allergens.get(`${op.group_key}/${op.option_key}`) ?? null }));
    await tx.query(
      `INSERT INTO order_items (id, order_id, menu_item_id, stable_key, name, quantity, unit_price_cents, options, line_subtotal_cents,
         line_tax_cents, special_instructions, for_person)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [o.orderId, itemId.get(line.item_key), line.item_key, line.name, line.qty, line.unit_cents, JSON.stringify(options),
        line.subtotal_cents, line.tax_cents, line.instructions, line.for_person]);
  }
  await tx.query(
    `INSERT INTO payments (id, order_id, stripe_account_id, payment_intent_id, status, amount_authorized_cents, application_fee_cents,
       capture_before, livemode, created_at, payment_method_brand, payment_method_last4)
     VALUES ($1, $2, $3, $4, 'AUTHORIZED', $5, $6, $7, $8, $9, $10, $11)`,
    [o.paymentId, o.orderId, o.pi.accountId, o.pi.id, o.pi.amountCents, q.application_fee_cents,
      o.pi.captureBefore ?? new Date(o.now.getTime() + CAPTURE_WINDOW_MS), o.livemode, o.now, o.pi.card?.brand ?? null, o.pi.card?.last4 ?? null]);
  return { acceptDeadlineAt };
}

/** A guest's light account (03 §5.2 step 2): found by email hash, else created passwordless. Linked later by magic link. */
export interface LightUserInput { readonly email: string; readonly emailHash: Buffer; readonly displayName: string; readonly locale: string | null }

/** New light users take the checkout's language (M8 A8); an existing account keeps its own setting. */
export async function lightUserFor(tx: PoolClient, u: LightUserInput, now: Date, newId: string): Promise<string> {
  const { email, emailHash, displayName } = u;
  const found = await tx.query<{ id: string }>("SELECT id FROM users WHERE email_hash = $1 AND status <> 'DELETED'", [emailHash]);
  if (found.rows[0]) return found.rows[0].id;
  await tx.query(
    `INSERT INTO users (id, auth_subject, email, email_hash, display_name, created_at, updated_at, locale)
     VALUES ($1, $2, $3, $4, $5, $6, $6, COALESCE($7, 'en-CA')) ON CONFLICT DO NOTHING`,
    [newId, `light:${newId}`, email, emailHash, displayName, now, u.locale]);
  const again = await tx.query<{ id: string }>("SELECT id FROM users WHERE email_hash = $1 AND status <> 'DELETED'", [emailHash]);
  if (!again.rows[0]) throw new Error("light user could not be created");
  return again.rows[0].id;
}
