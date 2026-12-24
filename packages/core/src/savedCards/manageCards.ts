// A person's saved cards on their account page (07 §8.4, 04 §9): see them, remove one, allow or stop paying from a chat.
// Allowing needs a fresh sign-in, because it lets something be bought later; stopping and removing never do.
import { AppError, type SavedCards, type SetCardChatBody } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { ClientBase } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import { ACCOUNT_RECENT_AUTH_MS } from "../account/index.ts";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { readSavedCards, toSavedCard, type SavedCardRow } from "./savedCardRows.ts";

/** Bump when the words next to "Allow payment from chat" change. */
export const CHAT_TEXT_VERSION = "2026-12";
export interface CardOwner { readonly userId: string; readonly recentAuthAt: Date }

export const own = (userId: string) => customerDbContext({ kind: "user", userId });

export function assertRecentSignIn(owner: CardOwner, now: Date): void {
  if (now.getTime() - owner.recentAuthAt.getTime() > ACCOUNT_RECENT_AUTH_MS) throw new AppError("STEP_UP_REQUIRED", "Sign in again to do this.");
}

/** Proof of each answer (Law 25, 04 §9), next to the state itself on the card. */
export async function recordChatConsent(tx: ClientBase, userId: string, granted: boolean, locale: string | null, at: Date): Promise<void> {
  await tx.query(
    `INSERT INTO consent_records (user_id, purpose, granted, method, text_version, locale, occurred_at)
     VALUES ($1, 'SAVED_PAYMENT_IN_CHAT', $2, 'ACCOUNT_SETTINGS', $3, COALESCE($4, (SELECT locale FROM users WHERE id = $1), 'en-CA'), $5)`, [userId, granted, CHAT_TEXT_VERSION, locale, at]);
}

/** The apps that may pay with a saved card right now: the main switch and the app's own, both on (06 §5.9b). */
export async function chatPaymentOn(tx: Pick<ClientBase, "query">, app: "chatgpt" | "claude"): Promise<boolean> {
  return await capabilityEnabled(tx, "mcp.saved_method_pay") && await capabilityEnabled(tx, `saved_pay.${app}`);
}

export async function cardsView(tx: ClientBase, userId: string, now: Date): Promise<SavedCards> {
  const cards = (await readSavedCards(tx, userId)).map((c) => toSavedCard(c, now));
  return { cards, chat_payment_available: await chatPaymentOn(tx, "claude") || await chatPaymentOn(tx, "chatgpt") };
}

export const listSavedCards = (deps: Pick<CommerceDeps, "pool" | "clock">, userId: string): Promise<SavedCards> =>
  withActor(deps.pool, own(userId), (tx) => cardsView(tx, userId, deps.clock.now()));

/** Forgets the card here at once; the worker then detaches it at the provider. */
export async function dropCard(tx: ClientBase, card: SavedCardRow, at: Date): Promise<void> {
  await tx.query(
    `UPDATE payment_methods_saved SET removed_at = $2, chat_allowed_at = NULL, brand = NULL, last4 = NULL, exp_month = NULL, exp_year = NULL, fingerprint = NULL
      WHERE id = $1`, [card.id, at]);
  await enqueueEffect(tx, { topic: "card.detach", aggregateId: card.id, effectKey: `card-detach:${card.id}`, availableAt: at, payload: { saved_method_id: card.id } });
}

async function mine(tx: ClientBase, userId: string, cardId: string): Promise<SavedCardRow> {
  const card = (await readSavedCards(tx, userId, true)).find((c) => c.id === cardId);
  if (!card) throw new AppError("NOT_FOUND", "Card not found");
  return card;
}

export async function removeSavedCard(deps: Pick<CommerceDeps, "pool" | "clock">, userId: string, cardId: string): Promise<SavedCards> {
  const now = deps.clock.now();
  return withActor(deps.pool, own(userId), async (tx) => {
    const card = await mine(tx, userId, cardId);
    await dropCard(tx, card, now);
    if (card.chat_allowed_at) await recordChatConsent(tx, userId, false, null, now);
    return cardsView(tx, userId, now);
  });
}

export async function setCardChat(deps: Pick<CommerceDeps, "pool" | "clock">, owner: CardOwner, cardId: string, body: SetCardChatBody): Promise<SavedCards> {
  const now = deps.clock.now();
  if (body.allowed) assertRecentSignIn(owner, now);
  return withActor(deps.pool, own(owner.userId), async (tx) => {
    const card = await mine(tx, owner.userId, cardId);
    if ((card.chat_allowed_at !== null) !== body.allowed) {
      await tx.query("UPDATE payment_methods_saved SET chat_allowed_at = $2, chat_text_version = $3 WHERE id = $1", [card.id, body.allowed ? now : null, CHAT_TEXT_VERSION]);
      await recordChatConsent(tx, owner.userId, body.allowed, body.locale, now);
      if (body.allowed) await cardNotice(tx, card.id, "account.card_chat_on", now);
    }
    return cardsView(tx, owner.userId, now);
  });
}

/** An email each time, so a change the person didn't make is noticed. */
export async function cardNotice(tx: ClientBase, cardId: string, template: "account.card_added" | "account.card_chat_on", at: Date): Promise<void> {
  await enqueueEffect(tx, { topic: "account.card_notice", aggregateId: cardId, effectKey: `${template}:${cardId}:${at.getTime()}`, availableAt: at, payload: { saved_method_id: cardId, template } });
}
