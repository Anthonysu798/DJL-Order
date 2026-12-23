// The customer's side of a case (09 §5): what they reported, our answers, and their reply. The same proof as tracking opens
// it (link or session). Notes and messages to the restaurant can't come back from the database function.
import { AppError, type OrderSupportReply, type OrderSupportThread } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { MINUTE_MS } from "@maple/domain";
import type { ClientBase } from "pg";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { cleanCustomerText, trackingActor, visibleOrder, type TrackingProof } from "../orders/index.ts";
import { enqueueEffect } from "../outbox/index.ts";

export const REPLY_LIMIT: SharedLimit = { name: "order.support_reply", max: 10, windowMs: 60 * MINUTE_MS };
type Case = OrderSupportThread["cases"][number];
interface Row { case_id: string; category: Case["category"]; status: string; opened_at: Date; description: string | null; message_id: string | null; author: string | null; body: string | null; sent_at: Date | null }

async function readThread(tx: ClientBase, orderId: string): Promise<OrderSupportThread> {
  const { rows } = await tx.query<Row>("SELECT * FROM order_support_thread($1)", [orderId]);
  const cases = new Map<string, Case>();
  for (const r of rows) {
    const c = cases.get(r.case_id) ?? {
      id: r.case_id, category: r.category, opened_at: r.opened_at.toISOString(), description: r.description, may_reply: r.status !== "CLOSED", messages: [],
      status: r.status === "RESOLVED" || r.status === "CLOSED" ? "DONE" as const : r.status === "WAITING_CUSTOMER" ? "ANSWERED" as const : "OPEN" as const,
    };
    if (r.message_id && r.body !== null && r.sent_at) c.messages.push({ id: r.message_id, from_us: r.author === "STAFF", body: r.body, sent_at: r.sent_at.toISOString() });
    cases.set(r.case_id, c);
  }
  return { cases: [...cases.values()].slice(0, 50) };
}

export async function getOrderSupport(deps: CommerceDeps, orderId: string, proof: TrackingProof): Promise<OrderSupportThread> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  return withActor(deps.pool, customerDbContext(actor), async (tx) => readThread(tx, (await visibleOrder(tx, actor, lookup, deps.clock.now())).id));
}

/** The worker puts the case back in the staff queue, so an answer never waits unseen. */
export async function replyToSupport(deps: CommerceDeps, orderId: string, proof: TrackingProof, input: OrderSupportReply): Promise<OrderSupportThread> {
  const body = cleanCustomerText(input.body, 1_000);
  if (!body) throw new AppError("VALIDATION_FAILED", "Write a message", { field: "body" });
  const now = deps.clock.now();
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  const order = await withActor(deps.pool, customerDbContext(actor), (tx) => visibleOrder(tx, actor, lookup, now));
  const retry = await hitSharedLimit({ pool: deps.pool }, REPLY_LIMIT, order.id);
  if (retry !== null) throw new AppError("RATE_LIMITED", "We have your messages. Give us a moment to answer.", { retry_after_s: retry });
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const id = uuidv7(now.getTime());
    const { rows } = await tx.query<{ ok: boolean }>("SELECT order_support_reply($1, $2, $3, $4, $5) AS ok", [id, order.id, input.case_id, body, now]);
    if (!rows[0]?.ok) throw new AppError("NOT_FOUND", "Conversation not found");
    await enqueueEffect(tx, { topic: "support.case", aggregateId: order.id, effectKey: `support.reply:${id}`, payload: { case_id: input.case_id, message_id: id } });
    return readThread(tx, order.id);
  });
}
