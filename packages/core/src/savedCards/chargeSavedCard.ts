// The worker's half of paying from a chat (06 §5.9b, 04 §9): sends the charge after the tap was committed, and finds out how
// it ended. Everything here can run again: the provider key is made from the attempt, so asking twice holds the money once.
// The order itself is only ever made by payments/onAuthorized, after reading the hold back.
import type { SavedCardChargeResult } from "@maple/adapters";
import { ATTEMPT_MACHINE, assertTransition, attemptOutcome, MINUTE_MS, type AttemptStatus, type QuoteBody } from "@maple/domain";
import type { PoolClient } from "pg";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { asProviderError, inSystemTx, onAuthorized, openException, type AuthorizedDeps, type SweepReport } from "../payments/index.ts";
import { chatPaymentOn } from "./manageCards.ts";
import { switchOf, type ChatApp } from "./offerSavedPay.ts";

export interface SavedChargeDeps extends AuthorizedDeps { readonly env: string }

/** After this long nobody is waiting for the food any more: a hold found now is released instead of becoming an order. */
const LATE_MS = 10 * MINUTE_MS;
/** The provider remembers a key for 24 hours; past this, asking again could charge anew, so staff look instead. */
const KEY_SAFE_MS = 23 * 60 * MINUTE_MS;
const NOT_SENT = "NOT_SENT";

interface Attempt {
  id: string; checkout_id: string; payment_attempt: number; status: AttemptStatus; amount_cents: number; created_at: Date; provider: string;
  account_id: string; quote_id: string; store_id: string; body: QuoteBody; customer_id: string; method_id: string; usable: boolean;
  /** The app the tap came from; null once the used code is swept, long after anything could still be sent. */
  app: ChatApp | null;
}

async function load(tx: PoolClient, attemptId: string): Promise<Attempt | null> {
  const { rows } = await tx.query<Attempt>(
    `SELECT a.id, a.checkout_id, a.payment_attempt, a.status, a.amount_cents, a.created_at, c.payment_provider AS provider, c.stripe_account_id AS account_id, c.quote_id,
            q.store_id, q.body, m.provider_customer_id AS customer_id, m.provider_method_id AS method_id,
            (m.removed_at IS NULL AND m.chat_allowed_at IS NOT NULL) AS usable, f.channel AS app
       FROM saved_payment_attempts a JOIN checkouts c ON c.id = a.checkout_id AND c.saved_attempt_id = a.id JOIN quotes q ON q.id = c.quote_id
       JOIN payment_methods_saved m ON m.id = a.saved_method_id
       LEFT JOIN saved_payment_confirmations f ON f.id = a.confirmation_id WHERE a.id = $1 FOR UPDATE OF c, a`, [attemptId]);
  return rows[0] ?? null;
}

async function move(tx: PoolClient, a: Attempt, to: AttemptStatus, now: Date, code: string | null = null): Promise<void> {
  if (a.status !== to) assertTransition(ATTEMPT_MACHINE, a.status, to);
  await tx.query("UPDATE saved_payment_attempts SET status = $2, failure_code = $3, updated_at = $4 WHERE id = $1", [a.id, to, code?.slice(0, 80) ?? null, now]);
}

/** Nothing is held: the checkout is free again, so the card in the chat can offer the payment link for the same total. */
async function release(tx: PoolClient, a: Attempt, to: "DECLINED" | "NEEDS_PAGE", code: string | null, now: Date): Promise<void> {
  await move(tx, a, to, now, code);
  await tx.query(
    `UPDATE checkouts SET status = 'OPEN', saved_attempt_id = NULL, payment_started_at = NULL, last_payment_error = NULL, payment_attempt = payment_attempt + 1,
       version = version + 1 WHERE id = $1 AND saved_attempt_id = $2 AND status = 'AWAITING_PAYMENT'`, [a.checkout_id, a.id]);
}

const change = (deps: SavedChargeDeps, id: string, run: (tx: PoolClient, a: Attempt, now: Date) => Promise<void>): Promise<void> =>
  inSystemTx(deps.pool, async (tx) => {
    const a = await load(tx, id);
    if (a && ATTEMPT_MACHINE.edges[a.status].length > 0) await run(tx, a, deps.clock.now()); // somebody else may have finished it
  });
const end = (deps: SavedChargeDeps, id: string, to: "DECLINED" | "NEEDS_PAGE", code: string | null) => change(deps, id, (tx, a, now) => release(tx, a, to, code, now));

/** Takes the attempt for sending. Null: nothing to send, because it is over or may no longer be paid this way. */
async function claim(deps: SavedChargeDeps, id: string): Promise<Attempt | null> {
  return inSystemTx(deps.pool, async (tx) => {
    const a = await load(tx, id);
    if (!a || ATTEMPT_MACHINE.edges[a.status].length === 0) return null;
    if (a.status !== "QUEUED") return a;
    const now = deps.clock.now();
    const late = now.getTime() - a.created_at.getTime() > LATE_MS;
    if (late || !a.usable || a.provider !== deps.payments.provider || !a.app || !(await chatPaymentOn(tx, switchOf(a.app)))) {
      await release(tx, a, "DECLINED", NOT_SENT, now);
      return null;
    }
    await move(tx, a, "SENT", now);
    return a; // still says QUEUED: this is the first time it is sent
  });
}

/** Writes down which hold is ours, so the order can be made from it. LATE: it came too late to become an order. */
async function keepHold(deps: SavedChargeDeps, id: string, intentId: string): Promise<"KEPT" | "LATE" | "ORDERED"> {
  return inSystemTx(deps.pool, async (tx) => {
    const a = await load(tx, id);
    if (!a) return "ORDERED"; // finished by somebody else
    if ((await tx.query("SELECT 1 FROM orders WHERE checkout_id = $1", [a.checkout_id])).rowCount) return "ORDERED";
    const late = deps.clock.now().getTime() - a.created_at.getTime() > LATE_MS;
    await tx.query("UPDATE saved_payment_attempts SET provider_payment_intent_id = $2 WHERE id = $1", [id, late ? null : intentId]);
    return late ? "LATE" : "KEPT";
  });
}

async function settleHold(deps: SavedChargeDeps, a: Attempt, intentId: string): Promise<void> {
  const kept = await keepHold(deps, a.id, intentId);
  const made = kept === "KEPT" ? await onAuthorized(deps, intentId, a.account_id) : kept;
  if (made === "ORDERED" || made === "CREATED" || made === "DUPLICATE") return change(deps, a.id, (tx, now, at) => move(tx, now, "AUTHORIZED", at));
  if (made === "LATE") {
    await deps.payments.cancelAuthorization({ paymentIntentId: intentId, accountId: a.account_id, reason: "abandoned" }, `saved-void:${a.id}`);
  }
  await end(deps, a.id, "DECLINED", NOT_SENT); // the hold is gone and there is no order
}

async function unclear(deps: SavedChargeDeps, id: string, why: string): Promise<Outcome> {
  await change(deps, id, (tx, a, now) => move(tx, a, "UNKNOWN", now));
  return { kind: "RETRY", error: why };
}

async function settle(deps: SavedChargeDeps, a: Attempt, result: SavedCardChargeResult): Promise<Outcome> {
  if (result.kind === "REFUSED") {
    await end(deps, a.id, result.reason === "BANK_CHECK" ? "NEEDS_PAGE" : "DECLINED", result.code);
    return { kind: "DONE" };
  }
  const outcome = attemptOutcome(result.intent.status);
  if (outcome === "UNKNOWN") return unclear(deps, a.id, "PROCESSING");
  if (outcome === "AUTHORIZED") await settleHold(deps, a, result.intent.id);
  else {
    if (result.intent.status !== "canceled") await deps.payments.cancelAuthorization({ paymentIntentId: result.intent.id, accountId: a.account_id, reason: "abandoned" }, `saved-void:${a.id}`);
    await end(deps, a.id, outcome, result.intent.lastErrorCode);
  }
  return { kind: "DONE" };
}

export async function settleSavedCharge(deps: SavedChargeDeps, attemptId: string): Promise<Outcome> {
  const a = await claim(deps, attemptId);
  if (!a) return { kind: "DONE" };
  let result: SavedCardChargeResult;
  try {
    result = await deps.payments.chargeSavedCard({
      accountId: a.account_id, customerId: a.customer_id, methodId: a.method_id, checkoutId: a.checkout_id, quoteId: a.quote_id, storeId: a.store_id,
      amountCents: a.amount_cents, applicationFeeCents: a.body.application_fee_cents, statementDescriptorSuffix: null, env: deps.env,
    }, `saved:${a.checkout_id}:${a.payment_attempt}`);
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    // A refused key says nothing about an earlier try that may have gone through.
    if (provider.kind === "UNKNOWN_OUTCOME" || provider.kind === "RATE_LIMITED" || (provider.kind === "AUTH" && a.status !== "QUEUED")) return unclear(deps, a.id, provider.kind);
    deps.logger.error("saved_pay.not_sent", { attempt_id: a.id, kind: provider.kind, code: provider.providerCode });
    await end(deps, a.id, "DECLINED", NOT_SENT);
    return { kind: "DONE" };
  }
  try {
    return await settle(deps, a, result);
  } catch (error) {
    const provider = asProviderError(error); // the charge did get an answer: ask again rather than call it "not sent"
    if (!provider) throw error;
    return unclear(deps, a.id, provider.kind);
  }
}

/** payment.saved_charge {attempt_id} */
export const chargeSavedCard = (deps: SavedChargeDeps, row: OutboxRow): Promise<Outcome> => settleSavedCharge(deps, String(row.payload["attempt_id"]));

/** saved_pay.settle (every minute): payments with no answer are asked about again with the same key; after 10 minutes staff
 *  hear about it. Used and expired codes go a day later. */
export async function settleSavedCharges(deps: SavedChargeDeps, limit = 50): Promise<SweepReport> {
  const now = deps.clock.now();
  const ago = (ms: number) => new Date(now.getTime() - ms);
  await deps.pool.query("DELETE FROM saved_payment_confirmations WHERE expires_at < $1", [ago(24 * 60 * MINUTE_MS)]);
  const { rows } = await deps.pool.query<{ id: string }>(
    `SELECT id FROM saved_payment_attempts WHERE status IN ('QUEUED', 'SENT', 'UNKNOWN') AND updated_at < $1 AND created_at > $2 ORDER BY updated_at LIMIT $3`,
    [ago(MINUTE_MS), ago(KEY_SAFE_MS), limit]);
  let changed = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      if ((await settleSavedCharge(deps, r.id)).kind === "DONE") changed++;
    } catch (error) {
      failed++;
      deps.logger.error("saved_pay.settle_failed", { attempt_id: r.id, err: error });
    }
  }
  await inSystemTx(deps.pool, async (tx) => {
    const stuck = await tx.query<{ id: string; checkout_id: string; store_id: string }>(
      `SELECT a.id, a.checkout_id, q.store_id FROM saved_payment_attempts a JOIN checkouts c ON c.id = a.checkout_id JOIN quotes q ON q.id = c.quote_id
        WHERE a.status IN ('QUEUED', 'SENT', 'UNKNOWN') AND a.created_at < $1
          AND NOT EXISTS (SELECT 1 FROM order_exceptions x WHERE x.type = 'PAYMENT_UNKNOWN' AND x.details->>'saved_attempt_id' = a.id::text) LIMIT 50`, [ago(LATE_MS)]);
    for (const s of stuck.rows) {
      await openException(tx, { orderId: null, storeId: s.store_id, type: "PAYMENT_UNKNOWN", severity: "P1", slaMinutes: 15, now, details: { saved_attempt_id: s.id, checkout_id: s.checkout_id } });
    }
  });
  return { checked: rows.length, changed, failed };
}
