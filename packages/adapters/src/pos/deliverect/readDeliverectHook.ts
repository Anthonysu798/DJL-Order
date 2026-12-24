// One of Deliverect's messages to us → a small typed event, or an error. The signature is checked on the exact bytes before
// anything is parsed: hex(HMAC-SHA256(secret, body)) in x-server-authorization-hmac-sha256, compared in constant time.
// Staging has no secret of its own: Deliverect signs with the channel link's id, which is in the body, so there a signature
// only proves the bytes arrived whole. That is why production refuses to start without our own secret (apps/api posConfig).
// Docs: https://developers.deliverect.com/reference/hmac-authentication
// Only status updates carry a time; those are held to our 5 minutes (AGENTS §5). Deliverect never sends a message again
// after any answer of ours (https://developers.deliverect.com/page/retry-policy), so a lost one has to be survivable.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { PosAdapterError } from "../posAdapterError.ts";
import type { DeliverectEvent, DeliverectHook, PosSoldOut, PosTicketStep } from "../types.ts";
import { BusyBody, MenuBody, RegisterBody, SnoozeBody, StatusBody } from "./deliverectSchemas.ts";

export const DELIVERECT_SIGNATURE_HEADER = "x-server-authorization-hmac-sha256";
const MAX_SKEW_MS = 5 * 60_000;

export interface DeliverectHookConfig {
  /** Our production secret; null only on staging. */
  readonly secret: string | null;
  readonly clock: { now(): Date };
}

export const deliverectSignature = (secret: string, rawBody: Uint8Array): string => createHmac("sha256", secret).update(rawBody).digest("hex");

const bad = (message: string) => new PosAdapterError("BAD_SIGNATURE", message);
const unreadable = (message: string) => new PosAdapterError("REJECTED", message);

/** What Deliverect signs with on staging: the link's id from the body, else the location's. */
function stagingSecret(body: unknown): string | null {
  const o = (Array.isArray(body) ? body[0] : body) as Record<string, unknown> | null | undefined;
  for (const key of ["channelLinkId", "channelLink", "locationId", "location"]) if (typeof o?.[key] === "string" && o[key]) return o[key];
  return null;
}

function parseJson(rawBody: Uint8Array): unknown {
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(rawBody)); } catch { throw unreadable("Deliverect's message is not JSON"); }
}

function checkSignature(secret: string | null, rawBody: Uint8Array, header: string | null): void {
  if (!secret || !header || !/^[0-9a-f]{64}$/i.test(header.trim())) throw bad("No Deliverect signature to check");
  const expected = Buffer.from(deliverectSignature(secret, rawBody), "hex");
  const given = Buffer.from(header.trim(), "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw bad("Deliverect signature mismatch");
}

/**
 * Their numbers (https://developers.deliverect.com/page/order-status) → what it means for the kitchen. "Received by the
 * POS" (2), "New" (10) and "Scheduled" (25) are not a yes. 95 means accepted by a till that never says more, so not ready.
 */
export function ticketStep(status: number): PosTicketStep {
  if (status === 25) return "HELD";
  if (status === 35 || status === 110) return "CANCELED";
  if (status === 126) return "CANCEL_REFUSED";
  if ([120, 121, 122, 124, 125].includes(status)) return "FAILED";
  if ([60, 70, 90].includes(status)) return "READY";
  if ([20, 40, 50, 95].includes(status)) return "CONFIRMED";
  return "RECEIVED"; // also couriers' numbers (80–89, 115): we book our own
}

/** An end we can't read means "off until told otherwise": selling what isn't there is the worse mistake. */
const until = (end: string): string | null => { const at = Date.parse(end); return Number.isNaN(at) ? null : new Date(at).toISOString(); };
const soldOut = (items: readonly { readonly plu: string; readonly snoozeEnd: string }[]): PosSoldOut[] => items.filter((i) => i.plu !== "").map((i) => ({ externalId: i.plu, until: until(i.snoozeEnd) }));

function read<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const r = schema.safeParse(body);
  if (!r.success) throw unreadable(`Deliverect's message has another shape (${r.error.issues.slice(0, 3).map((i) => i.path.slice(0, 3).join(".")).join(", ").slice(0, 120)})`);
  return r.data;
}

function statusEvent(body: unknown, now: Date): DeliverectEvent {
  const s = read(StatusBody, body);
  if (s.timeStamp) {
    const at = Date.parse(s.timeStamp);
    if (Number.isNaN(at) || Math.abs(now.getTime() - at) > MAX_SKEW_MS) throw bad("Deliverect's message is outside the allowed time window");
  }
  return { kind: "STATUS", linkId: s.channelLink, orderId: s.channelOrderId, step: ticketStep(s.status), status: s.status, eventId: `${s.orderId}:${s.status}:${s.timeStamp ?? ""}` };
}

function snoozeEvent(body: unknown): DeliverectEvent {
  const s = read(SnoozeBody, body);
  const last = s.operations.at(-1);
  const all = last?.allSnoozedItems ?? last?.data.allSnoozedItems;
  return { kind: "SNOOZE", linkId: s.channelLinkId, changes: s.operations.flatMap((o) => soldOut(o.data.items).map((i) => ({ ...i, off: o.action === "snooze" }))), all: all ? soldOut(all) : null };
}

export function readDeliverectHook(hook: DeliverectHook, rawBody: Uint8Array, headers: Headers, config: DeliverectHookConfig): DeliverectEvent {
  const header = headers.get(DELIVERECT_SIGNATURE_HEADER);
  let body: unknown;
  if (config.secret) { checkSignature(config.secret, rawBody, header); body = parseJson(rawBody); } else {
    body = parseJson(rawBody);
    checkSignature(stagingSecret(body), rawBody, header);
  }
  switch (hook) {
    case "REGISTER": { const r = read(RegisterBody, body); return { kind: "REGISTER", linkId: r.channelLinkId, locationId: r.locationId, status: r.status, code: r.channelLocationId }; }
    case "MENU": { const menus = read(MenuBody, body); return { kind: "MENU", linkId: menus[0]?.channelLinkId ?? "", menus }; }
    case "STATUS": return statusEvent(body, config.clock.now());
    case "SNOOZE": return snoozeEvent(body);
    case "BUSY": { const b = read(BusyBody, body); return { kind: "BUSY", linkId: b.channelLinkId, status: b.status, delayMinutes: b.delay ?? 0 }; }
  }
}
