// The fee form's rules before anything is sent: amount, and whole days in the pilot city's time.
import type { FeePayer, FeeProposalBody } from "@maple/contracts";
import { parsePriceToCents } from "../price-input/index.ts";

export interface FeeForm { readonly oneStore: boolean; readonly storeId: string; readonly payer: FeePayer; readonly amount: string; readonly first: string; readonly last: string }
export type FeeProblem = "store" | "amount" | "first" | "last";
const DAY = 86_400_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const clockMs = (at: number, zone: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
  return Date.parse(`${p["year"]}-${p["month"]}-${p["day"]}T${p["hour"]}:${p["minute"]}:${p["second"]}Z`);
};
/** Midnight of a "2027-03-14" day in that zone; checked twice because the offset can change that night. */
export function dayStart(day: string, zone: string): number {
  const wall = Date.parse(`${day}T00:00:00Z`);
  const guess = wall - (clockMs(wall, zone) - wall);
  return guess - (clockMs(guess, zone) - wall);
}
export const today = (now: number, zone: string) => new Date(clockMs(now, zone)).toISOString().slice(0, 10);
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

export function readFeeForm(f: FeeForm, now: number, zone: string): { readonly problems: readonly FeeProblem[]; readonly terms: Omit<FeeProposalBody, "reason"> | null } {
  const cents = f.payer === "NONE" ? 0 : parsePriceToCents(f.amount);
  const problems: FeeProblem[] = [];
  if (f.oneStore && !UUID.test(f.storeId.trim())) problems.push("store");
  if (cents === null || cents > 500 || (f.payer !== "NONE" && cents === 0)) problems.push("amount");
  if (!f.first || f.first < today(now, zone)) problems.push("first");
  if (f.last && f.last < f.first) problems.push("last");
  if (problems.length > 0 || cents === null) return { problems, terms: null };
  return {
    problems, terms: {
      store_id: f.oneStore ? f.storeId.trim().toLowerCase() : null, payer: f.payer, amount_cents: cents,
      effective_from: new Date(Math.max(dayStart(f.first, zone), now)).toISOString(), // "today" means from now on
      effective_to: f.last ? new Date(dayStart(nextDay(f.last), zone)).toISOString() : null, // the last day counts in full
    },
  };
}
