// Staff side of the waitlist: who waits where, and the one email that tells them. The email must be true when it goes
// out, so it needs a live restaurant in that city, or restaurant sign-ups switched on there, and the place itself open (EC-242).
import { AppError, type WaitlistInvite, type WaitlistPlace } from "@maple/contracts";
import type { PoolClient } from "pg";
import { capabilityEnabled, placeOpen } from "../access/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";

export const WAITLIST_INVITES_AT_ONCE = 500;
const DAY = 86_400_000;
/** Nobody waits two years for one email; asking again takes a moment. */
const KEEP_WAITING_MS = 730 * DAY;
/** Proof that the email was asked for: a keyed hash and dates, no address. CASL claims can be made for three years. */
const KEEP_PROOF_MS = 3 * 365 * DAY;

/** An address whose email could not be sent is not kept either. */
const KEEP_UNSENT_MS = 30 * DAY;

/** Entries from before the places had switches carry their own spelling ("north york"). Read through the same function as the
 *  switches, every entry lands in its city without being rewritten. */
const KEY = "city_key_of(province, place_key)";

type Row = Pick<WaitlistPlace, "kind" | "province" | "place_key" | "place" | "waiting"> & { since: Date };

async function liveCities(tx: PoolClient): Promise<Map<string, number>> {
  const { rows } = await tx.query<{ place: string; n: number }>(
    "SELECT province || ':' || city_key AS place, count(*)::int AS n FROM stores WHERE status = 'LIVE' AND NOT review_only GROUP BY 1");
  return new Map(rows.map((r) => [r.place, r.n]));
}

async function readPlaces(tx: PoolClient): Promise<WaitlistPlace[]> {
  const { rows } = await tx.query<Row>(
    `SELECT kind, province, ${KEY} AS place_key, mode() WITHIN GROUP (ORDER BY place) AS place, count(DISTINCT email_hash)::int AS waiting, min(created_at) AS since FROM waitlist_entries
      WHERE invited_at IS NULL GROUP BY kind, province, ${KEY} ORDER BY waiting DESC, place LIMIT 200`);
  const live = await liveCities(tx);
  const places: WaitlistPlace[] = [];
  for (const r of rows) {
    const stores = live.get(`${r.province}:${r.place_key}`) ?? 0;
    const ready = r.kind === "CUSTOMER" ? stores > 0 : await capabilityEnabled(tx, "signup.merchants", { province: r.province, city: r.place });
    places.push({ ...r, since: r.since.toISOString(), live_stores: r.kind === "CUSTOMER" ? stores : null, can_invite: ready && await placeOpen(tx, r.province, r.place_key) });
  }
  return places;
}

export async function listWaitlist(deps: AdminDeps, actor: AdminActor): Promise<WaitlistPlace[]> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  return inSystemTx(deps.pool, readPlaces);
}

/** The longest-waiting first, 500 at a time; the rest stay on the list and the button stays. */
export async function inviteWaitlist(deps: AdminDeps, actor: AdminActor, input: WaitlistInvite): Promise<WaitlistPlace[]> {
  allowRoles(actor, ["OPS", "ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`waitlist:${input.kind}:${input.province}:${input.place_key}`]); // two people pressing at once: the second finds nobody
    const place = (await readPlaces(tx)).find((p) => p.kind === input.kind && p.province === input.province && p.place_key === input.place_key);
    if (!place) throw new AppError("NOT_FOUND", "Nobody is waiting there");
    if (!place.can_invite) throw new AppError("INVALID_TRANSITION", "DJL Order isn't open there yet.", { reason: "NOT_OPEN_THERE" });
    const where = `kind = $1 AND province = $2 AND ${KEY} = $3 AND invited_at IS NULL`;
    const { rows } = await tx.query<{ id: string; email_hash: Buffer }>(
      `UPDATE waitlist_entries SET invited_at = $4 WHERE id IN (SELECT DISTINCT ON (email_hash) id FROM waitlist_entries WHERE email_hash IN (
         SELECT email_hash FROM waitlist_entries WHERE ${where} GROUP BY email_hash ORDER BY min(created_at) LIMIT ${WAITLIST_INVITES_AT_ONCE}) AND ${where} ORDER BY email_hash, created_at) RETURNING id, email_hash`,
      [input.kind, input.province, input.place_key, now]);
    // Someone who asked for North York and for Toronto waits for one city: one email, and the spare address goes at once.
    await tx.query(`UPDATE waitlist_entries SET invited_at = $4, email_enc = NULL WHERE ${where} AND email_hash = ANY ($5::bytea[])`, [input.kind, input.province, input.place_key, now, rows.map((r) => r.email_hash)]);
    if (rows.length === 0) throw new AppError("NOT_FOUND", "Nobody is waiting there"); // someone else just told them
    for (const { id } of rows) await enqueueEffect(tx, { topic: "waitlist.invite", aggregateId: id, effectKey: `waitlist.invite:${id}`, payload: { entry_id: id } });
    await writeAudit(tx, actor, { action: "waitlist.invited", targetKind: "waitlist", targetId: `${input.kind}:${input.province}:${input.place_key}`, before: null, after: { emails: rows.length }, reason: input.reason, now });
    return readPlaces(tx);
  });
}

/** Worker. */
export async function sweepWaitlist(deps: Pick<AdminDeps, "pool" | "clock">): Promise<number> {
  const now = deps.clock.now().getTime();
  await deps.pool.query("UPDATE waitlist_entries SET email_enc = NULL WHERE email_enc IS NOT NULL AND invited_at < $1", [new Date(now - KEEP_UNSENT_MS)]);
  return (await deps.pool.query("DELETE FROM waitlist_entries WHERE (invited_at IS NULL AND created_at < $1) OR invited_at < $2", [new Date(now - KEEP_WAITING_MS), new Date(now - KEEP_PROOF_MS)])).rowCount ?? 0;
}
