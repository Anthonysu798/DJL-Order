// Messages from DJL Order's support team to the restaurant about one order (09 §5). Read-only for the restaurant in P0:
// staff ask by phone for anything urgent, and the owner also gets the message by email.
import { AppError, type StoreOrderMessages } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";

export async function readStoreMessages(deps: { readonly pool: Pool }, actor: MerchantActor, orderId: string): Promise<StoreOrderMessages> {
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const order = (await tx.query<{ store_id: string }>("SELECT store_id FROM orders WHERE id = $1", [orderId])).rows[0];
    if (!order) throw new AppError("NOT_FOUND", "Order not found");
    requireRole(actor, order.store_id, "STAFF");
    const { rows } = await tx.query<{ id: string; body: string; sent_at: Date }>("SELECT id, body, sent_at FROM store_support_messages($1)", [orderId]);
    return { messages: rows.map((m) => ({ id: m.id, body: m.body, sent_at: m.sent_at.toISOString() })) };
  });
}
