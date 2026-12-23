// Canadian postal-code rules for delivery addresses (01 addresses CHECK, 05 §3.1). First letter ↔ province.
import { DomainError } from "../errors.ts";
import type { Province } from "../tax/index.ts";

const FIRST_LETTER: Readonly<Record<string, readonly Province[]>> = {
  A: ["NL"], B: ["NS"], C: ["PE"], E: ["NB"], G: ["QC"], H: ["QC"], J: ["QC"], K: ["ON"], L: ["ON"], M: ["ON"], N: ["ON"], P: ["ON"],
  R: ["MB"], S: ["SK"], T: ["AB"], V: ["BC"], X: ["NT", "NU"], Y: ["YT"],
};
const SHAPE = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/;

/** "m5v2t6" → "M5V 2T6". Throws when it is not a Canadian postal code. */
export function normalizePostalCode(input: string): string {
  const compact = input.replace(/[\s-]/g, "").toUpperCase();
  if (!SHAPE.test(compact)) throw new DomainError("INVALID_ADDRESS", "Enter a valid Canadian postal code", { field: "postal_code" });
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}

/** True when the postal code belongs to the province (cross-province addresses are blocked, 03 §3.1). */
export function postalMatchesProvince(postalCode: string, province: Province): boolean {
  return (FIRST_LETTER[postalCode.trim().charAt(0).toUpperCase()] ?? []).includes(province);
}

/** Forward sortation area ("M5V"): the only part of an address that may appear in chat output or analytics. */
export function postalFsa(postalCode: string): string {
  return postalCode.replace(/[\s-]/g, "").slice(0, 3).toUpperCase();
}
