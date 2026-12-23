// Offers by email (CASL, LEGAL-002): `users.marketing_opt_in_at` is the current answer, `consent_records` the proof of
// every change. Nothing sends marketing yet; whatever does must read the first and offer a way out.
import type { SetMarketingBody } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { ClientBase } from "pg";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";

/** Bump when the words next to the checkbox or switch change. */
const TEXT_VERSION = "2026-12";
type Method = "CHECKBOX_CHECKOUT" | "ACCOUNT_SETTINGS";

async function record(tx: ClientBase, r: { userId: string; granted: boolean; method: Method; locale: string; at: Date }): Promise<void> {
  await tx.query(
    `INSERT INTO consent_records (user_id, purpose, granted, method, text_version, locale, occurred_at) VALUES ($1, 'MARKETING_EMAIL', $2, $3, $4, $5, $6)`,
    [r.userId, r.granted, r.method, TEXT_VERSION, r.locale, r.at]);
  await tx.query("UPDATE users SET marketing_opt_in_at = $2, marketing_consent_source = $3, updated_at = $4, version = version + 1 WHERE id = $1", [r.userId, r.granted ? r.at : null, r.granted ? r.method : null, r.at]);
}

/** The checkbox at checkout, once the order exists. The address there is unproven, so it only ever sets a first answer:
 *  it can never switch offers back on for someone who turned them off. */
export async function recordCheckoutConsent(tx: ClientBase, c: { userId: string; optedInAt: Date | null; locale: string | null }): Promise<void> {
  if (!c.optedInAt) return;
  const { rows } = await tx.query("SELECT 1 FROM consent_records WHERE user_id = $1 AND purpose = 'MARKETING_EMAIL' LIMIT 1", [c.userId]);
  if (rows.length === 0) await record(tx, { userId: c.userId, granted: true, method: "CHECKBOX_CHECKOUT", locale: c.locale ?? "en-CA", at: c.optedInAt });
}

export async function setMarketingConsent(deps: Pick<CommerceDeps, "pool" | "clock">, userId: string, body: SetMarketingBody): Promise<void> {
  await withActor(deps.pool, customerDbContext({ kind: "user", userId }), async (tx) => {
    const now = (await tx.query<{ on: boolean }>("SELECT marketing_opt_in_at IS NOT NULL AS on FROM users WHERE id = $1 FOR UPDATE", [userId])).rows[0]?.on ?? false;
    if (now !== body.email) await record(tx, { userId, granted: body.email, method: "ACCOUNT_SETTINGS", locale: body.locale, at: deps.clock.now() });
  });
}
