// Everything we hold about one person, in plain JSON (PIPEDA access, Law 25 portability). The person downloads it
// themselves, or an ADMIN hands it over for a request that came another way (EC-202): one list, so both are the same copy.
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import { listAddressBook } from "../address/index.ts";
import { customerDbContext } from "../cart/index.ts";

const EXPORT_ORDERS = 1_000;
export interface PersonalCopyDeps { readonly pool: Pool; readonly piiKey: Uint8Array; readonly clock: { now(): Date } }

export async function personalCopy(deps: PersonalCopyDeps, userId: string): Promise<Record<string, unknown>> {
  const addresses = await listAddressBook(deps, userId);
  return withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    const all = async (sql: string) => (await tx.query<Record<string, unknown>>(sql, [userId])).rows;
    const [profile] = await all("SELECT display_name, email, locale, created_at, marketing_opt_in_at FROM users WHERE id = $1");
    const orders = await all(
      `SELECT o.id, o.short_code, s.name AS restaurant, o.placed_at, o.fulfillment_type, o.fulfillment_status, o.payment_status, o.refund_status, o.total_cents::int AS total_cents,
              (SELECT jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity, 'options', i.options, 'instructions', i.special_instructions) ORDER BY i.id)
                 FROM order_items i WHERE i.order_id = o.id) AS items
         FROM orders o LEFT JOIN stores s ON s.id = o.store_id WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT ${EXPORT_ORDERS}`);
    // Through the thread, so a report sent from the order's link is here too, and a driver's safety report never is (0034).
    const reports = await all(
      `SELECT DISTINCT ON (t.opened_at, t.case_id) o.id AS order_id, t.category, t.description, t.status, t.opened_at AS created_at, COALESCE(p.photos, 0) AS photos
         FROM orders o CROSS JOIN LATERAL order_support_thread(o.id) t LEFT JOIN my_report_photos() p ON p.case_id = t.case_id WHERE o.user_id = $1 ORDER BY t.opened_at, t.case_id`);
    const messages = await all(
      `SELECT o.id AS order_id, t.author, t.body, t.sent_at FROM orders o CROSS JOIN LATERAL order_support_thread(o.id) t WHERE o.user_id = $1 AND t.message_id IS NOT NULL ORDER BY t.sent_at`);
    const consents = await all("SELECT purpose, granted, method, occurred_at FROM consent_records WHERE user_id = $1 ORDER BY id");
    const waitlist = (await tx.query("SELECT kind, place, province, created_at, invited_at FROM my_waitlist()")).rows; // 0043: only the person in this context
    const passkeys = await all("SELECT label, created_at, last_used_at FROM passkeys WHERE user_id = $1 ORDER BY created_at");
    const cards = await all("SELECT brand, last4, exp_month, exp_year, created_at, chat_allowed_at FROM payment_methods_saved WHERE user_id = $1 AND removed_at IS NULL ORDER BY created_at");
    return { exported_at: deps.clock.now().toISOString(), currency: "CAD", profile: profile ?? null, addresses, orders, problem_reports: reports, support_messages: messages, consents, passkeys, saved_cards: cards, waitlist };
  });
}
