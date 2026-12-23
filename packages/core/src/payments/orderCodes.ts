// Human-facing order numbers (01 §1: 6 Crockford base32 chars, shown as "K7P-2QX") and 4-digit pickup codes.
import { randomInt } from "node:crypto";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function newShortCode(): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += CROCKFORD[randomInt(CROCKFORD.length)];
  return `${s.slice(0, 3)}-${s.slice(3)}`;
}

export function newPickupCode(): string {
  return String(randomInt(10_000)).padStart(4, "0");
}
