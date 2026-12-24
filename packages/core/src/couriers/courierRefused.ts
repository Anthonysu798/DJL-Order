// EC-260: the courier company closed or blocked the restaurant's account, or its keys were changed there. A refused key can be
// a hiccup (an expired token), so then the account is asked once more with a read; if that is refused too, courier delivery is
// hidden and the owner is told by email. Deliveries already booked carry on.
import type { DeliveryAdapter } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { auditCourier } from "./courierRows.ts";

/** Codes that are about the account, not about one trip. https://github.com/uber/uber-direct-sdk (openapi.yaml, errors) ·
 *  https://developer.doordash.com/en-US/docs/drive/reference/errors (401 and 403) */
const CERTAIN: ReadonlySet<string> = new Set(["customer_suspended", "customer_blocked", "customer_not_found", "missing_payment"]);
const MAYBE: ReadonlySet<string> = new Set([
  "invalid_client", "unauthorized_client", "access_denied", "unauthorized", "authentication_error", "authorization_error", "forbidden", "http_401", "http_403",
]);

/** Structural read: core imports the adapters as types only. */
const codeOf = (error: unknown): { readonly kind: string; readonly code: string } | null => {
  const e = error as { name?: unknown; kind?: unknown; providerCode?: unknown } | null;
  return e?.name === "DeliveryAdapterError" ? { kind: String(e.kind), code: typeof e.providerCode === "string" ? e.providerCode : "" } : null;
};

const CHECK_MS = 8_000;
export async function checkCourier(adapter: DeliveryAdapter): Promise<"GOOD" | "REFUSED" | "NO_ANSWER"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([adapter.check(), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("timeout")), CHECK_MS); })]);
    return "GOOD";
  } catch (error) {
    return codeOf(error)?.kind === "REJECTED" ? "REFUSED" : "NO_ANSWER";
  } finally {
    clearTimeout(timer);
  }
}

export interface RefusedCourier { readonly accountId: string; readonly storeId: string; readonly adapter: DeliveryAdapter; readonly error: unknown }

/** Call with any error from the restaurant's own account. Never throws because of the company. */
export async function noteCourierRefusal(deps: { readonly pool: Pool; readonly clock: Clock }, r: RefusedCourier): Promise<boolean> {
  const code = codeOf(r.error)?.code ?? "";
  if (!CERTAIN.has(code) && !(MAYBE.has(code) && await checkCourier(r.adapter) === "REFUSED")) return false;
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const done = await tx.query(
      "UPDATE courier_accounts SET status = 'SUSPENDED', last_error = $3, checked_at = $4, version = version + 1 WHERE id = $1 AND store_id = $2 AND status = 'ACTIVE'", [r.accountId, r.storeId, code, now]);
    if (!done.rowCount) return false; // somebody noticed first, or it was disconnected
    await auditCourier(tx, { storeId: r.storeId, userId: null, action: "courier.stopped", accountId: r.accountId, after: { code }, now });
    await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: r.storeId, effectKey: `courier-stopped:${r.accountId}:${now.getTime()}`, availableAt: now,
      payload: { template: "store.courier_stopped", store_id: r.storeId, channel: "EMAIL" } });
    return true;
  });
}
