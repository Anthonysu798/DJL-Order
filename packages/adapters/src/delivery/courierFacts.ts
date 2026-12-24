// Turns provider text into the few facts we keep. Everything here is untrusted: names, vehicles, links and times are
// cleaned or dropped, because a wrong courier name must never make a booked delivery unreadable.
import { createHash } from "node:crypto";
import { z } from "zod";
import { DeliveryAdapterError, type CourierStatus, type DeliverySnapshot } from "./types.ts";

const MAX_CENTS = 1_000_000;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
/** A create sent this long ago has ended one way or the other (same margin as core's CREATE_SETTLES_MS). */
const CREATE_SETTLES_MS = 2 * 60_000;

export const centsSchema = z.number().int().min(0).max(MAX_CENTS);
export const timeSchema = z.string().max(40).regex(ISO_TIME).transform((s, ctx) => {
  const at = new Date(s);
  if (!Number.isNaN(at.getTime())) return at;
  ctx.addIssue({ code: "custom", message: "not a time" });
  return z.NEVER;
});
/** Nice to have: anything unusable becomes null. */
export const optional = <T extends z.ZodType>(schema: T) => schema.nullish().catch(null).transform((v) => v ?? null);

/** One line of plain text: no control, zero-width or direction characters, at most `max` characters. */
export function cleanText(text: string, max: number): string {
  return [...text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("").trim();
}

/** Both providers send "John D."; we keep the first name only (05 §4.2). */
export function firstName(name: string | null): string | null {
  const first = cleanText(name ?? "", 200).split(" ")[0]?.replace(/[^\p{L}\p{M}'’-]/gu, "") ?? "";
  return [...first].slice(0, 40).join("") || null;
}

/** https on one of the provider's own domains, else null: this link is shown to customers. */
export function trackingLink(link: string | null, domains: readonly string[]): string | null {
  if (!link || link.length > 500 || !URL.canParse(link)) return null;
  const url = new URL(link);
  const known = domains.some((d) => url.hostname === d || url.hostname.endsWith(`.${d}`));
  return known && url.protocol === "https:" && !url.username && !url.password && !url.port ? url.toString() : null;
}

/** An amount we send. A bad one is our bug; refused here, before anything is booked. */
export function centsToSend(cents: number): number {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new DeliveryAdapterError("REJECTED", "invalid_amount");
  return cents;
}

/** Providers refuse a pickup time in the past; leaving it out means "now". */
export const futureTime = (at: Date, now: Date): string | undefined => (at.getTime() - now.getTime() > 60_000 ? at.toISOString() : undefined);

/** "Not there" proves nothing while the create may still be on its way. */
export const createHasSettled = (requestedAt: Date | null | undefined, now: Date): boolean =>
  !!requestedAt && now.getTime() - requestedAt.getTime() >= CREATE_SETTLES_MS;

/** A read has no event id of its own. The same facts give the same id, so a poll that finds nothing new is a no-op. */
export function snapshotOf(facts: Omit<DeliverySnapshot, "eventId">): DeliverySnapshot {
  const key = JSON.stringify([facts.providerDeliveryId, facts.status satisfies CourierStatus, facts.courierFirstName, facts.courierVehicle, facts.trackingUrl, facts.pickupEta, facts.dropoffEta, facts.costCents]);
  return { ...facts, eventId: `read_${createHash("sha256").update(key).digest("hex").slice(0, 32)}` };
}
