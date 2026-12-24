// Kept in this browser from the sign-up link until the store is created, at most 30 days: signing up means leaving for the
// email code and often coming back another day. A partner's name only, nothing about the person.
import { SignUpPartner } from "@maple/contracts";

const KEY = "maple.signup.via";
const KEEP_MS = 30 * 86_400_000;
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const browser = (): Store | null => { try { return window.localStorage; } catch { return null; } };

/** The partner a link names; anything we don't know is no partner. */
export function partnerIn(raw: string | string[] | undefined): SignUpPartner | null {
  return SignUpPartner.safeParse(Array.isArray(raw) ? raw[0] : raw).data ?? null;
}

export function rememberPartner(partner: SignUpPartner, now = Date.now(), store = browser()): void {
  try { store?.setItem(KEY, JSON.stringify({ partner, at: now })); } catch { /* blocked: staff can set it on the store page */ }
}

export function rememberedPartner(now = Date.now(), store = browser()): SignUpPartner | null {
  try {
    const kept = JSON.parse(store?.getItem(KEY) ?? "null") as { partner?: string; at?: number } | null;
    return kept && typeof kept.at === "number" && now - kept.at < KEEP_MS ? partnerIn(kept.partner) : null;
  } catch { return null; }
}

export function forgetPartner(store = browser()): void {
  try { store?.removeItem(KEY); } catch { /* blocked: it runs out by itself */ }
}
