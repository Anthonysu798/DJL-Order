// team.invite {invite_id}: the invite email (08 §2). The address is stored encrypted on the invite only until the send
// is settled, then erased. An invite withdrawn, claimed or expired in the meantime sends nothing. The address owner did
// not ask for this mail, so one address gets at most MAX_PER_ADDRESS_DAY invites a day across all businesses.
import { LOCALE_URL_PREFIX } from "@maple/contracts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { decryptPii } from "../pii/index.ts";
import { record, sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

export const MAX_PER_ADDRESS_DAY = 5;

interface InviteRow { id: string; email_enc: Buffer | null; locale: NotificationLocale | null; business: string; open: boolean; recent: number }

export async function sendTeamInvite(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<InviteRow>(
    `SELECT i.id, i.email_enc, i.locale, m.operating_name AS business,
       (i.claimed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > $2) AS open,
       (SELECT count(*)::int FROM merchant_invites p WHERE p.email_hash = i.email_hash AND p.created_at > $2::timestamptz - interval '24 hours'
          AND p.created_at < i.created_at) AS recent
     FROM merchant_invites i JOIN merchants m ON m.id = i.merchant_id WHERE i.id = $1`, [String(row.payload["invite_id"]), now]);
  const invite = rows[0];
  if (!invite) return { kind: "DEAD", error: "invite not found" };
  const erase = () => deps.pool.query("UPDATE merchant_invites SET email_enc = NULL WHERE id = $1", [invite.id]);
  if (!invite.email_enc) return { kind: "DONE" };
  if (!invite.open) { await erase(); return { kind: "DONE" }; }
  const locale = invite.locale ?? "en-CA";
  const about = { kind: "INVITE", id: invite.id, template: "team.invite", locale, orderId: null };
  if (invite.recent >= MAX_PER_ADDRESS_DAY) {
    await record(deps, { ...about, key: row.effectKey, channel: "EMAIL", status: "SUPPRESSED", providerId: null });
    await erase();
    return { kind: "DONE" };
  }
  const text = deps.render("MERCHANT", "team.invite", locale, "EMAIL",
    { store: invite.business, sign_in_url: `${deps.webOrigin}/${LOCALE_URL_PREFIX[locale]}/sign-in` });
  if (text && deps.sender.supports("EMAIL")) {
    const retry = await sendOne(deps, { key: row.effectKey, channel: "EMAIL", to: decryptPii(deps.piiKey, invite.email_enc), ...text }, about);
    if (retry) return retry;
  }
  await erase();
  return { kind: "DONE" };
}
