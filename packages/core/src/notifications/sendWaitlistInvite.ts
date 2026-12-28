// waitlist.invite {entry_id}: the one email someone on the waitlist asked for (EC-003, CASL). The address is erased as soon
// as the send is final, whatever the outcome: there is nothing more to write to them about.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { decryptPii } from "../pii/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

export async function sendWaitlistInvite(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const id = String(row.payload["entry_id"]);
  const { rows } = await deps.pool.query<{ kind: "CUSTOMER" | "RESTAURANT"; email_enc: Buffer; place: string; locale: NotificationLocale }>(
    "SELECT kind, email_enc, place, locale FROM waitlist_entries WHERE id = $1 AND invited_at IS NOT NULL AND email_enc IS NOT NULL", [id]);
  const e = rows[0];
  if (!e || !deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const customer = e.kind === "CUSTOMER";
  const template = customer ? "waitlist.open" : "waitlist.sign_up";
  const url = `${deps.webOrigin}${customer ? "/search" : "/sign-in?mode=signup"}`;
  const text = deps.render(customer ? "CUSTOMER" : "MERCHANT", template, e.locale, "EMAIL", { place: e.place, url, leave_url: `${deps.webOrigin}/waitlist/leave` });
  if (!text) return { kind: "DONE" };
  const again = await sendOne(deps, { key: row.effectKey, channel: "EMAIL", to: decryptPii(deps.piiKey, e.email_enc), ...text }, { kind: "WAITLIST", id, template, locale: e.locale, orderId: null });
  if (again) return again;
  await deps.pool.query("UPDATE waitlist_entries SET email_enc = NULL WHERE id = $1", [id]);
  return { kind: "DONE" };
}
