// Webhook verification for the Stripe adapter (04 §5 step 1, AGENTS §5): raw body, 300 s tolerance, signature
// failure → PaymentsProviderError("SIGNATURE"). Snapshot (Connect) events use webhooks.constructEvent; thin v2 events
// (account capability/requirements updates) use parseEventNotification with their own destination secret.
// Docs (fetched 2026-12-20): https://docs.stripe.com/webhooks/signature.md (→ events/manage-webhook-endpoints:
//   constructEvent for snapshot events, parseEventNotification for thin events) · https://docs.stripe.com/connect/accounts-v2.md
// The processor re-retrieves `objectId` before acting (04 §5 step 4), so only ids and types leave this file.
import { PaymentsProviderError, type VerifiedPaymentEvent, type VerifiedThinEvent } from "../types.ts";
import type { StripeClientLike } from "./stripeClient.ts";

export const WEBHOOK_TOLERANCE_SECONDS = 300;

function signatureError(kind: "snapshot" | "thin"): PaymentsProviderError {
  return new PaymentsProviderError("SIGNATURE", `Stripe ${kind} webhook signature could not be verified`);
}

function stringField(value: unknown, key: string): string | null {
  if (typeof value !== "object" || value === null || !(key in value)) return null;
  const field: unknown = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.length > 0 ? field : null;
}

export function verifySnapshotEvent(client: StripeClientLike, secret: string, rawBody: string, header: string): VerifiedPaymentEvent {
  if (!secret) throw signatureError("snapshot");
  let event;
  try {
    event = client.webhooks.constructEvent(rawBody, header, secret, WEBHOOK_TOLERANCE_SECONDS);
  } catch {
    throw signatureError("snapshot");
  }
  const objectId = stringField(event.data.object, "id");
  const objectType = stringField(event.data.object, "object");
  if (objectId === null || objectType === null) throw new PaymentsProviderError("INVALID_REQUEST", "Stripe event has no data.object id/object");
  return {
    id: event.id,
    type: event.type,
    account: event.account ?? null,
    objectId,
    objectType,
    livemode: event.livemode,
    createdAt: new Date(event.created * 1000),
  };
}

export function verifyThinEventNotification(client: StripeClientLike, secret: string, rawBody: string, header: string): VerifiedThinEvent {
  if (!secret) throw signatureError("thin");
  let note;
  try {
    note = client.parseEventNotification(rawBody, header, secret, WEBHOOK_TOLERANCE_SECONDS);
  } catch {
    throw signatureError("thin");
  }
  const createdAt = new Date(note.created);
  if (Number.isNaN(createdAt.getTime())) throw new PaymentsProviderError("INVALID_REQUEST", "Stripe thin event has no valid created time");
  return {
    id: note.id,
    type: note.type,
    relatedObjectId: stringField(note.related_object, "id"),
    livemode: note.livemode,
    createdAt,
  };
}
