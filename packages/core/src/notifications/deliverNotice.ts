// One notice to one address: skips finished sends, records the outcome, and says whether the effect must retry. The
// notifications row keeps template, channel and status — never the address or the text (AGENTS §5 Privacy).
import type { OutboundChannel } from "@maple/adapters";
import type { Outcome } from "../outbox/index.ts";
import type { NoticeChannel, NotifyDeps } from "./notifyDeps.ts";

/** Row status for this send: SENT / FAILED are final; UNKNOWN = one send may have gone out (review M3). */
async function priorStatus(deps: NotifyDeps, key: string): Promise<string | null> {
  const { rows } = await deps.pool.query<{ status: string }>("SELECT status FROM notifications WHERE effect_key = $1", [key]);
  return rows[0]?.status ?? null;
}
const FINAL = new Set(["SENT", "DELIVERED", "FAILED", "SUPPRESSED"]);

export async function record(deps: NotifyDeps, n: { key: string; kind: string; id: string; channel: string; template: string; locale: string; orderId: string | null; status: string; providerId: string | null }) {
  await deps.pool.query(
    `INSERT INTO notifications (id, recipient_kind, recipient_id, channel, template, locale, order_id, status, provider_message_id, effect_key, created_at)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (effect_key) DO UPDATE SET status = EXCLUDED.status, provider_message_id = EXCLUDED.provider_message_id`,
    [n.kind, n.id, n.channel, n.template, n.locale, n.orderId, n.status, n.providerId, n.key, deps.clock.now()]);
}

/** Structural read of the adapters' NotifyProviderError (core imports adapters as types only). */
function notifyErrorKind(error: unknown): string {
  const e = error as { name?: unknown; kind?: unknown } | null;
  return e && e.name === "NotifyProviderError" && typeof e.kind === "string" ? e.kind : "UNKNOWN";
}

type Delivered = { readonly status: "SENT"; readonly providerId: string } | { readonly status: "FAILED" | "UNKNOWN"; readonly providerId: null };
type Message = { readonly key: string; readonly channel: NoticeChannel; readonly send: () => Promise<{ readonly providerMessageId: string }> };
type Mail = { readonly key: string; readonly channel: OutboundChannel; readonly to: string; readonly subject: string | null; readonly body: string; readonly locale?: string };
type About = Omit<Parameters<typeof record>[1], "key" | "channel" | "status" | "providerId">;

/** Sent → SENT; REJECTED (this recipient) and GONE (a browser that left) → FAILED, final; TRANSIENT (definitely not sent) → retry; UNKNOWN (may have
 * been sent; no provider idempotency) → recorded UNKNOWN and resent at most once, then FAILED — at most two copies
 * of a notice, never eight (review M3, DECISIONS-LOG 2026-12-21). */
async function deliver(deps: NotifyDeps, m: Message, prior: string | null): Promise<Outcome | Delivered> {
  try {
    const sent = await m.send();
    return { status: "SENT", providerId: sent.providerMessageId };
  } catch (error) {
    const kind = notifyErrorKind(error);
    const code = (error as { providerCode?: unknown } | null)?.providerCode;
    deps.logger.warn("notify.send_failed", { channel: m.channel, kind, code: typeof code === "string" ? code : null }); // no address, no text
    if (kind === "REJECTED" || kind === "GONE") return { status: "FAILED", providerId: null };
    if (kind === "UNKNOWN") return prior === "UNKNOWN" ? { status: "FAILED", providerId: null } : { status: "UNKNOWN", providerId: null };
    return { kind: "RETRY", error: "send failed" };
  }
}

/** One send to one target: skips finished ones, records the outcome, says whether the effect must retry. */
export async function sendWith(deps: NotifyDeps, m: Message, row: About): Promise<Outcome | null> {
  const prior = await priorStatus(deps, m.key);
  if (prior && FINAL.has(prior)) return null;
  const r = await deliver(deps, m, prior);
  if ("kind" in r) return r;
  await record(deps, { ...row, key: m.key, channel: m.channel, status: r.status, providerId: r.providerId });
  return r.status === "UNKNOWN" ? { kind: "RETRY", error: "send outcome unknown" } : null;
}

/** The same for an email or a text, through the configured sender. */
export const sendOne = (deps: NotifyDeps, m: Mail, row: About): Promise<Outcome | null> =>
  sendWith(deps, { key: m.key, channel: m.channel, send: () => deps.sender.send({ channel: m.channel, to: m.to, subject: m.subject, body: m.body, idempotencyKey: m.key, ...(m.locale ? { locale: m.locale } : {}) }) }, row);
