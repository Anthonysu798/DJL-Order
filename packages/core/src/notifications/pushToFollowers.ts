// The same news as the email and the text, on every browser that follows the order (07 §7): the order's code, its stage and
// the way back to it, encrypted for that browser. Never items, addresses, names or amounts. Best effort: a lost push is not
// an incident, because the email or text says the same.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { capabilityEnabled } from "../access/index.ts";
import { decryptBytes } from "../pii/index.ts";
import { PUSH_SWITCH } from "../push/index.ts";
import { sendWith } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

/** After two hours "your order is ready" is no news any more. */
const KEEP_FOR_S = 2 * 3_600;
interface Follower { id: string; endpoint: string; p256dh: string; auth_secret_enc: Buffer }
export interface PushNews { readonly orderId: string; readonly userId: string; readonly template: string; readonly locale: NotificationLocale; readonly vars: Readonly<Record<string, string>> }

export async function pushToFollowers(deps: NotifyDeps, row: OutboxRow, news: PushNews): Promise<Outcome | null> {
  const { push } = deps;
  const text = push ? deps.render("CUSTOMER", news.template, news.locale, "PUSH", news.vars) : null;
  if (!push || !text) return null;
  const { rows } = await deps.pool.query<Follower>("SELECT id, endpoint, p256dh, auth_secret_enc FROM push_subscriptions WHERE order_id = $1 AND revoked_at IS NULL ORDER BY created_at", [news.orderId]);
  if (rows.length === 0 || !(await capabilityEnabled(deps.pool, PUSH_SWITCH))) return null;
  const { pathname, hash } = new URL(news.vars["track_url"] ?? "/", deps.webOrigin);
  const payload = JSON.stringify({ title: text.subject ?? "DJL Order", body: text.body, url: `${pathname}${hash}`, tag: news.orderId });
  let retry: Outcome | null = null;
  for (const f of rows) {
    const send = async () => {
      try {
        const sent = await push.send({ endpoint: f.endpoint, p256dh: f.p256dh, auth: decryptBytes(deps.piiKey, f.auth_secret_enc) },
          { payload, topic: news.orderId.replaceAll("-", ""), ttlSeconds: KEEP_FOR_S });
        await deps.pool.query("UPDATE push_subscriptions SET last_success_at = $2 WHERE id = $1", [f.id, deps.clock.now()]);
        return sent;
      } catch (error) {
        if ((error as { kind?: unknown } | null)?.kind === "GONE") await deps.pool.query("DELETE FROM push_subscriptions WHERE id = $1", [f.id]);
        throw error;
      }
    };
    const r = await sendWith(deps, { key: `${row.effectKey}:PUSH:${f.id}`, channel: "PUSH", send },
      { kind: "CUSTOMER", id: news.userId, template: news.template, locale: news.locale, orderId: news.orderId });
    retry ??= r;
  }
  return retry;
}
