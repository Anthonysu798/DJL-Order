// Whether the Pay button may appear under a total, and the one-time code behind it (06 §5.9b, 04 §9). The code goes to
// our own card only; it proves that the person saw this price with this card and tapped.
import type { SavedPayOffer } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { MINUTE_MS, quoteKind, savedPayRefusal, type SavedPayRefusal } from "@maple/domain";
import type { ClientBase } from "pg";
import { loadCartStore, newToken, tokenHash, type CommerceDeps } from "../cart/index.ts";
import { loadQuote, type QuoteRecord } from "../quote/index.ts";
import { chatPaymentOn, own } from "./manageCards.ts";
import { brandOf, readSavedCards, type SavedCardRow } from "./savedCardRows.ts";

/** The assistants whose cards can carry the button; each has its own switch. */
export type ChatApp = "CLAUDE" | "CHATGPT";
export const switchOf = (app: ChatApp): "claude" | "chatgpt" => (app === "CLAUDE" ? "claude" : "chatgpt");

/** How long one code works, and never longer than the price it belongs to (06 §5.9b). */
const CODE_MS = 10 * MINUTE_MS;

export interface OwnContact { readonly phoneEnc: Buffer | null; readonly firstName: string | null; readonly lastInitial: string | null }

/** Name and phone the person gave us before, on a payment page, next to their own email address. Never somebody else's. */
export async function lastOwnContact(tx: ClientBase, userId: string): Promise<OwnContact | null> {
  const { rows } = await tx.query<{ phone: Buffer | null; first: string | null; initial: string | null }>(
    `SELECT c.contact_phone_enc AS phone, c.contact_first_name AS first, c.contact_last_initial AS initial
       FROM checkouts c JOIN users u ON u.id = c.user_id AND u.email_hash = c.contact_email_hash
      WHERE c.user_id = $1 AND c.status = 'COMPLETED' ORDER BY (c.contact_phone_enc IS NULL), c.created_at DESC LIMIT 1`, [userId]);
  const r = rows[0];
  return r ? { phoneEnc: r.phone, firstName: r.first, lastInitial: r.initial } : null;
}

/** Null when this card may pay for this quote now. The same rule decides about the button and about the tap. */
export async function refusalFor(tx: ClientBase, userId: string, quote: QuoteRecord, card: SavedCardRow | null, now: Date): Promise<SavedPayRefusal | null> {
  const { rows } = await tx.query<{ paid: number; declined: number }>(
    `SELECT count(*) FILTER (WHERE status NOT IN ('DECLINED', 'NEEDS_PAGE'))::int AS paid,
            count(*) FILTER (WHERE status = 'DECLINED' AND failure_code IS DISTINCT FROM 'NOT_SENT')::int AS declined
       FROM saved_payment_attempts WHERE user_id = $1 AND created_at > $2`, [userId, new Date(now.getTime() - 86_400_000)]);
  const pickup = quote.body.fulfillment === "PICKUP";
  return savedPayRefusal({
    now, amountCents: quote.body.total_cents, paidToday: rows[0]?.paid ?? 0, declinedToday: rows[0]?.declined ?? 0,
    // The driver needs a phone number too; without one the payment page asks for it.
    addressKnown: pickup || (quoteKind(quote.body) === "FINAL" && ((await lastOwnContact(tx, userId))?.phoneEnc ?? null) !== null),
    card: card ? { chatAllowed: card.chat_allowed_at !== null, expMonth: card.exp_month, expYear: card.exp_year, checkedAt: card.checked_at } : null,
  });
}

/** Null whenever anything is missing: the total then simply comes with the payment link, as before. */
export async function offerSavedPay(deps: Pick<CommerceDeps, "pool" | "clock" | "tokenPepper">, who: { userId: string; app: ChatApp }, quoteId: string): Promise<Omit<SavedPayOffer, "terms_url"> | null> {
  const now = deps.clock.now();
  return withActor(deps.pool, own(who.userId), async (tx) => {
    if (!(await chatPaymentOn(tx, switchOf(who.app)))) return null;
    const quote = await loadQuote(tx, quoteId);
    if (quote.expiresAt <= now) return null;
    let card: SavedCardRow | null = null;
    for (const c of await readSavedCards(tx, who.userId)) {
      if (await refusalFor(tx, who.userId, quote, c, now) === null) { card = c; break; }
    }
    if (!card) return null;
    const store = await loadCartStore(tx, quote.cartId);
    const code = newToken();
    const expiresAt = new Date(Math.min(quote.expiresAt.getTime(), now.getTime() + CODE_MS));
    await tx.query(
      `INSERT INTO saved_payment_confirmations (id, code_hash, user_id, channel, cart_id, quote_id, saved_method_id, amount_cents, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [uuidv7(now.getTime()), tokenHash(deps.tokenPepper, "saved_pay", code), who.userId, who.app, quote.cartId, quote.id, card.id, quote.body.total_cents, now, expiresAt]);
    return {
      payment_method_ref: card.id, brand: brandOf(card.brand), last4: card.last4, amount_cents: quote.body.total_cents,
      confirm_nonce: code, expires_at: expiresAt.toISOString(),
      seller: { legal_name: store.legalName, address: store.address },
    };
  });
}
