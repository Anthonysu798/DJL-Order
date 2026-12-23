// Event JSON produced by the mock, shaped like Stripe's so the real webhook route and processor run unchanged:
// snapshot events `{ id, object:'event', type, account, created, livemode, data:{ object } }` and thin v2 event
// notifications `{ id, object:'v2.core.event', type, created (ISO), livemode, related_object }`.
// Event types: https://docs.stripe.com/api/events/types · thin: https://docs.stripe.com/connect/accounts-v2.md
import { PaymentsProviderError, type VerifiedPaymentEvent, type VerifiedThinEvent } from "../types.ts";
import { nextMockId, type MockIntent, type MockPaymentsState, type MockSession } from "./mockState.ts";

export interface MockStripeEvent {
  readonly id: string;
  readonly object: "event";
  readonly type: string;
  readonly account: string;
  readonly created: number;
  readonly livemode: false;
  readonly data: { readonly object: Readonly<Record<string, unknown>> & { readonly id: string; readonly object: string } };
}

export interface MockThinEvent {
  readonly id: string;
  readonly object: "v2.core.event";
  readonly type: string;
  readonly created: string;
  readonly livemode: false;
  readonly related_object: { readonly id: string; readonly type: string; readonly url: string };
}

export const ACCOUNT_CAPABILITY_EVENT = "v2.core.account[configuration.merchant].capability_status_updated";

export function sessionObject(session: MockSession): MockStripeEvent["data"]["object"] {
  return {
    id: session.id, object: "checkout.session", status: session.status, mode: "payment", currency: "cad",
    amount_total: session.amountTotal, payment_intent: session.paymentIntentId, metadata: { ...session.metadata }, livemode: false,
  };
}

export function intentObject(pi: MockIntent): MockStripeEvent["data"]["object"] {
  return {
    id: pi.id, object: "payment_intent", status: pi.status, amount: pi.amount, amount_capturable: pi.amountCapturable,
    amount_received: pi.amountReceived, currency: pi.currency, capture_method: "manual", metadata: { ...pi.metadata },
    latest_charge: pi.latestChargeId, last_payment_error: pi.lastErrorCode ? { code: pi.lastErrorCode, decline_code: pi.lastErrorCode } : null,
    livemode: false,
  };
}

export function snapshotEvent(state: MockPaymentsState, type: string, account: string, object: MockStripeEvent["data"]["object"], now: Date): MockStripeEvent {
  return { id: nextMockId(state, "evt"), object: "event", type, account, created: Math.floor(now.getTime() / 1000), livemode: false, data: { object } };
}

export function accountThinEvent(state: MockPaymentsState, accountId: string, now: Date): MockThinEvent {
  return {
    id: nextMockId(state, "evt"), object: "v2.core.event", type: ACCOUNT_CAPABILITY_EVENT, created: now.toISOString(), livemode: false,
    related_object: { id: accountId, type: "v2.core.account", url: `/v2/core/accounts/${accountId}` },
  };
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

function text(value: unknown, key: string): string {
  const v = field(value, key);
  if (typeof v !== "string" || v.length === 0) throw new PaymentsProviderError("INVALID_REQUEST", `Mock event is missing "${key}"`);
  return v;
}

function parse(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new PaymentsProviderError("INVALID_REQUEST", "Mock event body is not JSON");
  }
}

/** Reads an already signature-checked snapshot event body. */
export function readSnapshotEvent(rawBody: string): VerifiedPaymentEvent {
  const event = parse(rawBody);
  const created = field(event, "created");
  const account = field(event, "account");
  const object = field(field(event, "data"), "object");
  return {
    id: text(event, "id"),
    type: text(event, "type"),
    account: typeof account === "string" ? account : null,
    objectId: text(object, "id"),
    objectType: text(object, "object"),
    livemode: field(event, "livemode") === true,
    createdAt: new Date((typeof created === "number" ? created : 0) * 1000),
  };
}

/** Reads an already signature-checked thin event body. */
export function readThinEvent(rawBody: string): VerifiedThinEvent {
  const event = parse(rawBody);
  const related = field(event, "related_object");
  const relatedId = field(related, "id");
  const createdAt = new Date(text(event, "created"));
  if (Number.isNaN(createdAt.getTime())) throw new PaymentsProviderError("INVALID_REQUEST", "Mock thin event has an invalid created time");
  return {
    id: text(event, "id"),
    type: text(event, "type"),
    relatedObjectId: typeof relatedId === "string" ? relatedId : null,
    livemode: field(event, "livemode") === true,
    createdAt,
  };
}
