// The drop-off as the customer confirmed it on the checkout page (05 §3.2, 0008 note): sealed with the PII key on the
// delivery quote, copied to the order quote, and opened only by the worker for the courier request (05 §4.2).
// Recipient name and phone are not in here: they come from the checkout contact at dispatch.
import { createHmac } from "node:crypto";
import { decryptPii, encryptPii } from "../pii/index.ts";

export interface DropoffSnapshot {
  readonly line1: string;
  readonly line2: string | null;
  readonly city: string;
  readonly province: string;
  readonly postal_code: string;
  readonly lat: number;
  readonly lng: number;
  readonly notes: string | null;
  readonly leave_at_door: boolean;
}

const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const optText = (v: unknown, max: number): boolean => v === null || text(v, max);

/** Shape check on both sides of the cipher: a sealed blob is only ever what this module wrote. */
function checked(v: unknown): DropoffSnapshot {
  const d = v as Record<string, unknown>;
  const ok = typeof v === "object" && v !== null && text(d.line1, 120) && optText(d.line2, 40) && text(d.city, 60)
    && typeof d.province === "string" && /^[A-Z]{2}$/.test(d.province) && typeof d.postal_code === "string" && /^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(d.postal_code)
    && typeof d.lat === "number" && d.lat >= 41 && d.lat <= 84 && typeof d.lng === "number" && d.lng >= -142 && d.lng <= -52
    && optText(d.notes, 280) && typeof d.leave_at_door === "boolean";
  if (!ok) throw new Error("invalid drop-off snapshot"); // a bug, never user input (inputs are validated at the edge)
  return {
    line1: d.line1 as string, line2: (d.line2 as string | null) ?? null, city: d.city as string, province: d.province as string,
    postal_code: d.postal_code as string, lat: d.lat as number, lng: d.lng as number, notes: (d.notes as string | null) ?? null,
    leave_at_door: d.leave_at_door as boolean,
  };
}

export function sealDropoff(piiKey: Uint8Array, d: DropoffSnapshot): Buffer {
  return encryptPii(piiKey, JSON.stringify(checked(d)));
}

export function openDropoff(piiKey: Uint8Array, sealed: Buffer): DropoffSnapshot {
  return checked(JSON.parse(decryptPii(piiKey, sealed)));
}

/** QUOTE-008 cache key and delivery_quotes.address_hash: keyed HMAC over everything the courier receives (street, unit,
 * city, point, notes, leave-at-door), so an edited buzzer note is a new quote, never a stale cached one. */
export function dropoffHash(pepper: Uint8Array, d: DropoffSnapshot): Buffer {
  const text = (s: string | null) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const norm = [text(d.line1), text(d.line2), text(d.city), d.province, text(d.postal_code), d.lat.toFixed(6), d.lng.toFixed(6), (d.notes ?? "").trim(),
    d.leave_at_door ? "1" : "0"].join("|");
  return createHmac("sha256", pepper).update(`dropoff:${norm}`).digest();
}

/** What the page shows back: unit, postal code and city — never the street line (it was typed there anyway). */
export function dropoffSummary(d: DropoffSnapshot): string {
  return [d.line2, `${d.postal_code}, ${d.city}`].filter(Boolean).join(" · ").slice(0, 120);
}
