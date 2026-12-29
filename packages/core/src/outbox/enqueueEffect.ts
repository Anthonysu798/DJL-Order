// Transactional outbox (specs/00 §5 steps 5–6, AGENTS §5 Money). Called inside the same transaction as the state
// change; the worker performs the external call after commit. `effectKey` is deterministic (e.g. `capture:{order_id}`)
// and is sent to the provider as its idempotency key, so a duplicate enqueue is a no-op and a re-send is de-duplicated.
import type { ClientBase } from "pg";

export type OutboxTopic =
  | "payment.saved_charge" | "payment.capture" | "payment.void" | "payment.refund" | "appfee.refund"
  | "pos.submit" | "pos.cancel" | "delivery.create" | "delivery.cancel" | "delivery.refresh" | "notify.send" | "webhook.process" | "webhook.conflict_check" | "store.stop_orders" | "store.resume_orders"
  | "merchant.notify" | "customer.receipt" | "order.deadline_timer" | "order.auto_accept" | "checkout.expire_session" | "order.cancel_approved" | "order.pickup_instead" | "team.invite" | "admin.alert" | "support.case" | "driver.notify" | "order.unwatched" | "account.farewell" | "account.passkey_added" | "account.card_notice" | "card.detach" | "card.tidy" | "card.forget_customer" | "waitlist.invite" | "growth.order_placed" | "duty.alert";

/** A customer notice is always about an order: the worker finds the address through it. */
export interface CustomerNotice { readonly order_id: string; readonly audience: "CUSTOMER"; readonly template: string; readonly refund_id?: string; readonly message_id?: string }
/** Restaurant notices: PUSH = board only, SMS = the store's alert numbers, EMAIL = every active owner. What the text needs
 *  beyond the store and order is loaded by the worker from the fee change, support message or dispute named here. */
export type MerchantNotice = { readonly template: string; readonly channel: "PUSH" | "SMS" | "EMAIL"; readonly fee_proposal_id?: string; readonly permit_id?: string; readonly payout_id?: string; readonly credit_payout_id?: string; readonly blockers?: readonly string[]; readonly message_id?: string; readonly dispute_id?: string }
  & ({ readonly order_id: string } | { readonly store_id: string });

/** A text to a driver: their link (the worker derives the secret again), or that the delivery is no longer theirs. */
export type DriverNotice =
  | { readonly kind: "LINK"; readonly delivery_id: string; readonly assignment_id: string }
  | { readonly kind: "OFF"; readonly delivery_id: string; readonly driver_id: string };

/** An email to every ADMIN. `fallback` names a template every language already has, sent while `template` has no text
 *  yet; `actor` is the staff id that did it, for templates that say so. */
export interface AdminAlert { readonly template: string; readonly key: string; readonly scope: string; readonly fallback?: string; readonly actor?: string }

interface EffectBase {
  readonly aggregateId: string;
  readonly effectKey: string;
  readonly availableAt?: Date;
}
/** Payloads hold ids and amounts only — never PII (the worker loads what it needs). Notices are typed per topic: a
 *  store notice queued as notify.send once died in the worker because it had no order (DECISIONS-LOG 2026-12-21, M9). */
export type Effect = EffectBase & (
  | { readonly topic: "notify.send"; readonly payload: CustomerNotice }
  | { readonly topic: "merchant.notify"; readonly payload: MerchantNotice }
  | { readonly topic: "team.invite"; readonly payload: { readonly invite_id: string } }
  | { readonly topic: "admin.alert"; readonly payload: AdminAlert }
  /** The person on duty; never anything about a customer. */
  | { readonly topic: "duty.alert"; readonly payload: { readonly template: "duty.opened" | "duty.late" | "duty.gave_up" | "duty.invariant"; readonly what: string; readonly where: string } }
  | { readonly topic: "support.case"; readonly payload: { readonly case_id: string; readonly message_id?: string } }
  | { readonly topic: "driver.notify"; readonly payload: DriverNotice }
  | { readonly topic: "account.farewell"; readonly payload: { readonly request_id: string } }
  | { readonly topic: "account.passkey_added"; readonly payload: { readonly user_id: string } }
  | { readonly topic: "account.card_notice"; readonly payload: { readonly saved_method_id: string; readonly template: string } }
  | { readonly topic: "card.detach"; readonly payload: { readonly saved_method_id: string } }
  | { readonly topic: "waitlist.invite"; readonly payload: { readonly entry_id: string } }
  | { readonly topic: Exclude<OutboxTopic, "waitlist.invite" | "account.card_notice" | "card.detach" | "account.farewell" | "account.passkey_added" | "notify.send" | "merchant.notify" | "team.invite" | "admin.alert" | "support.case" | "driver.notify" | "duty.alert">; readonly payload: Record<string, unknown> }
);

/** Returns false when an effect with the same key already exists (nothing new is queued). */
export async function enqueueEffect(tx: ClientBase, effect: Effect): Promise<boolean> {
  // app_rw may insert into the outbox but not read it (0009_roles_rls.sql). ON CONFLICT needs the row to pass the
  // SELECT policy, so instead: plain INSERT inside a savepoint, and a unique violation on effect_key means "already queued".
  await tx.query("SAVEPOINT enqueue_effect");
  try {
    await tx.query(
      `INSERT INTO outbox (topic, aggregate_id, effect_key, payload, available_at) VALUES ($1, $2, $3, $4, COALESCE($5, now()))`,
      [effect.topic, effect.aggregateId, effect.effectKey, JSON.stringify(effect.payload), effect.availableAt ?? null],
    );
    await tx.query("RELEASE SAVEPOINT enqueue_effect");
    return true;
  } catch (error) {
    await tx.query("ROLLBACK TO SAVEPOINT enqueue_effect");
    if ((error as { code?: string; constraint?: string }).code === "23505") return false;
    throw error;
  }
}
