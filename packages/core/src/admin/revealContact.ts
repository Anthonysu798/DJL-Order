// One customer contact detail, once, with a reason (09 §12, ADM-014). The audit row says who, which field and why, never
// the value. SUPPORT only on orders whose open problem report they have taken ("own cases", 09 §1); FINANCE never.
// Needs a second step ≤ 5 min old: an open console left on a desk must not hand out phone numbers.
import { AppError, type RevealPiiBody, type RevealPiiResult } from "@maple/contracts";
import { inSystemTx } from "../payments/index.ts";
import { decryptPii } from "../pii/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function revealContact(deps: AdminDeps & { readonly piiKey: Uint8Array }, actor: AdminActor, orderId: string, body: RevealPiiBody): Promise<RevealPiiResult> {
  allowRoles(actor, ["SUPPORT", "OPS", "ADMIN"]);
  assertRecentAdminAuth(actor, deps.clock.now());
  if (!UUID.test(orderId)) throw new AppError("NOT_FOUND", "Order not found");
  return inSystemTx(deps.pool, async (tx) => {
    const c = (await tx.query<{ email: Buffer | null; phone: Buffer | null; first: string | null; initial: string | null; mine: boolean }>(
      `SELECT c.contact_email_enc AS email, c.contact_phone_enc AS phone, c.contact_first_name AS first, c.contact_last_initial AS initial,
              EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = o.id AND x.assigned_to = $2 AND x.status <> 'RESOLVED'
                        AND x.type IN ('ALLERGY_REPORT', 'CUSTOMER_REPORT')) AS mine
         FROM orders o JOIN checkouts c ON c.id = o.checkout_id WHERE o.id = $1`, [orderId, actor.userId])).rows[0];
    if (!c) throw new AppError("NOT_FOUND", "Order not found");
    if (actor.role === "SUPPORT" && !c.mine) throw new AppError("ROLE_NOT_ALLOWED", "Take the open item for this order first");
    const sealed = body.field === "PHONE" ? c.phone : c.email;
    await writeAudit(tx, actor, {
      action: "order.reveal_pii", targetKind: "order", targetId: orderId, before: null, after: { field: body.field, found: sealed !== null }, reason: body.reason, now: deps.clock.now(),
    });
    const name = c.first ? `${c.first}${c.initial ? ` ${c.initial}.` : ""}` : null;
    return { field: body.field, name, value: sealed ? decryptPii(deps.piiKey, sealed) : null };
  });
}
