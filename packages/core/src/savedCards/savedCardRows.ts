// Rows of payment_methods_saved and what a person sees of them (04 §9). Only brand, last four and expiry ever leave.
import { CardBrand, type SavedCard } from "@maple/contracts";
import { SAVED_PAY_CHECK_MS, localParts } from "@maple/domain";
import type { ClientBase } from "pg";

export interface SavedCardRow {
  readonly id: string; readonly provider_method_id: string; readonly provider_customer_id: string; readonly brand: string; readonly last4: string;
  readonly exp_month: number; readonly exp_year: number; readonly fingerprint: string | null; readonly checked_at: Date; readonly chat_allowed_at: Date | null;
  readonly chat_text_version: string | null;
}

export const MAX_SAVED_CARDS = 5;
const COLUMNS = "id, provider_method_id, provider_customer_id, brand, last4, exp_month, exp_year, fingerprint, checked_at, chat_allowed_at, chat_text_version";

/** The person's cards, newest first. RLS keeps it to their own. */
export async function readSavedCards(tx: ClientBase, userId: string, lock = false): Promise<SavedCardRow[]> {
  const { rows } = await tx.query<SavedCardRow>(
    `SELECT ${COLUMNS} FROM payment_methods_saved WHERE user_id = $1 AND removed_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 20${lock ? " FOR UPDATE" : ""}`, [userId]);
  return rows;
}

/** Our own list of brands; anything new from the provider shows as "other" rather than failing. */
export const brandOf = (brand: string): CardBrand => {
  const known = CardBrand.safeParse(brand);
  return known.success ? known.data : "other";
};

function stateOf(card: SavedCardRow, now: Date): SavedCard["state"] {
  const month = localParts(now, "America/Toronto").date.slice(0, 7);
  if (`${card.exp_year}-${String(card.exp_month).padStart(2, "0")}` < month) return "EXPIRED";
  return now.getTime() - card.checked_at.getTime() > SAVED_PAY_CHECK_MS ? "CHECK_DUE" : "READY";
}

export const toSavedCard = (card: SavedCardRow, now: Date): SavedCard => ({
  card_id: card.id, brand: brandOf(card.brand), last4: card.last4, exp_month: card.exp_month, exp_year: card.exp_year,
  chat_allowed: card.chat_allowed_at !== null, state: stateOf(card, now),
});
