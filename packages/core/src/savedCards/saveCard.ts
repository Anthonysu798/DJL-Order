// Saving a card (04 §9): the page gets a one-time setup from the provider, the person types the card into the provider's
// own form, and we store the label only after reading the result back from the provider. Adding cards is how thieves test
// stolen numbers, so it needs an account, a fresh sign-in, and few tries a day.
import { AppError, type FinishCardSetupBody, type SavedCards, type StartCardSetupResult } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { ClientBase } from "pg";
import type { CommerceDeps } from "../cart/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { asProviderError } from "../payments/index.ts";
import { assertRecentSignIn, cardNotice, cardsView, chatPaymentOn, CHAT_TEXT_VERSION, dropCard, own, recordChatConsent, type CardOwner } from "./manageCards.ts";
import { MAX_SAVED_CARDS, readSavedCards } from "./savedCardRows.ts";

type Deps = Pick<CommerceDeps, "pool" | "clock" | "payments">;
/** How long the card form works. It bounds the time, not the tries: a refused number can be followed by another in the same form
 *  until it closes. Counting those is needed before the switches go on (DECISIONS-LOG 2026-12-23, card testing). */
const FORM_OPEN_MS = 15 * 60_000;
const SETUP_LIMIT: SharedLimit = { name: "cards.setup", max: 10, windowMs: 86_400_000 };

async function ask<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const provider = asProviderError(error);
    if (!provider) throw error;
    if (provider.kind === "NOT_FOUND") throw new AppError("NOT_FOUND", "Card not found");
    throw new AppError("PROVIDER_UNAVAILABLE", "Cards can't be saved right now; try again in a minute");
  }
}

const customerRow = async (tx: ClientBase, userId: string, provider: string) => (await tx.query<{ provider_customer_id: string; livemode: boolean }>(
  "SELECT provider_customer_id, livemode FROM payment_customers WHERE user_id = $1 AND provider = $2", [userId, provider])).rows[0];

/** One customer at the provider per person. Two tabs at once ask with the same key, so they get the same one. */
async function customerFor(deps: Deps, userId: string): Promise<string> {
  const { provider } = deps.payments;
  const known = await withActor(deps.pool, own(userId), (tx) => customerRow(tx, userId, provider));
  if (known) return known.provider_customer_id;
  const made = await ask(() => deps.payments.createCardCustomer(userId, `card-customer:${userId}`));
  return withActor(deps.pool, own(userId), async (tx) => {
    await tx.query("INSERT INTO payment_customers (user_id, provider, livemode, provider_customer_id, created_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
      [userId, provider, made.livemode, made.customerId, deps.clock.now()]);
    const row = await customerRow(tx, userId, provider);
    if (!row) throw new AppError("PROVIDER_UNAVAILABLE", "Cards can't be saved right now; try again in a minute");
    return row.provider_customer_id;
  });
}

export async function startCardSetup(deps: Deps, owner: CardOwner, idempotencyKey: string): Promise<StartCardSetupResult> {
  assertRecentSignIn(owner, deps.clock.now());
  const { count, on } = await withActor(deps.pool, own(owner.userId), async (tx) => ({
    count: (await readSavedCards(tx, owner.userId)).length, on: await chatPaymentOn(tx, "claude") || await chatPaymentOn(tx, "chatgpt"),
  }));
  if (!on) throw new AppError("CHANNEL_PAUSED", "Paying from a chat isn't available right now."); // no other use for a saved card yet
  if (count > MAX_SAVED_CARDS) throw new AppError("VALIDATION_FAILED", "Remove a card before adding another", { reason: "TOO_MANY_CARDS" });
  const retry = await hitSharedLimit(deps, SETUP_LIMIT, `user:${owner.userId}`);
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many cards tried today. Try again tomorrow.", { retry_after_s: retry });
  const customerId = await customerFor(deps, owner.userId);
  const setup = await ask(() => deps.payments.startCardSetup(customerId, `card-setup:${owner.userId}:${idempotencyKey}`));
  await withActor(deps.pool, own(owner.userId), (tx) => enqueueEffect(tx, {
    topic: "card.close_setup", aggregateId: owner.userId, effectKey: `card-close:${setup.setupId}`, payload: { setup_id: setup.setupId },
    availableAt: new Date(deps.clock.now().getTime() + FORM_OPEN_MS),
  }));
  return { provider: deps.payments.provider, setup_id: setup.setupId, client_secret: setup.clientSecret, publishable_key: deps.payments.publishableKey };
}

type Setup = Awaited<ReturnType<Deps["payments"]["retrieveCardSetup"]>>;

async function store(tx: ClientBase, deps: Deps, owner: CardOwner, setup: Setup, body: FinishCardSetupBody): Promise<void> {
  const now = deps.clock.now();
  const card = setup.card;
  if (!card) return;
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`cards:${owner.userId}`]); // two tabs finishing the same card
  // The same setup sent twice changes nothing; a card that was removed since does not come back.
  if ((await tx.query("SELECT 1 FROM payment_methods_saved WHERE provider_method_id = $1", [card.methodId])).rowCount) return;
  const before = await readSavedCards(tx, owner.userId, true);
  const same = card.fingerprint === null ? [] : before.filter((c) => c.fingerprint === card.fingerprint);
  if (before.length - same.length >= MAX_SAVED_CARDS) throw new AppError("VALIDATION_FAILED", "Remove a card before adding another", { reason: "TOO_MANY_CARDS" });
  // Typed again because it was 30 days old: their answer stands, unless the words they agreed to have changed since.
  const had = same.some((c) => c.chat_allowed_at !== null);
  const kept = same.some((c) => c.chat_allowed_at !== null && c.chat_text_version === CHAT_TEXT_VERSION);
  const allowed = kept || body.allow_chat;
  for (const old of same) await dropCard(tx, old, now);
  const id = uuidv7(now.getTime());
  await tx.query(
    `INSERT INTO payment_methods_saved (id, user_id, provider, livemode, provider_customer_id, provider_method_id, brand, last4, exp_month, exp_year, fingerprint,
       created_at, checked_at, chat_allowed_at, chat_text_version) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [id, owner.userId, deps.payments.provider, setup.livemode, card.customerId, card.methodId, card.brand.slice(0, 24), card.last4, card.expMonth, card.expYear, card.fingerprint,
      now, setup.createdAt, allowed ? now : null, allowed ? CHAT_TEXT_VERSION : null]);
  if (allowed ? !kept : had) await recordChatConsent(tx, owner.userId, allowed, body.locale, now);
  if (allowed && !kept) await cardNotice(tx, id, "account.card_chat_on", now); // also when a known card is typed again
  else if (same.length === 0) await cardNotice(tx, id, "account.card_added", now);
}

export async function finishCardSetup(deps: Deps, owner: CardOwner, body: FinishCardSetupBody): Promise<SavedCards> {
  if (body.allow_chat) assertRecentSignIn(owner, deps.clock.now());
  const customer = await withActor(deps.pool, own(owner.userId), (tx) => customerRow(tx, owner.userId, deps.payments.provider));
  if (!customer) throw new AppError("NOT_FOUND", "Card not found");
  const setup = await ask(() => deps.payments.retrieveCardSetup(body.setup_id));
  if (setup.customerId !== customer.provider_customer_id || setup.livemode !== customer.livemode) throw new AppError("NOT_FOUND", "Card not found"); // someone else's
  if (setup.status !== "SUCCEEDED") throw new AppError("INVALID_TRANSITION", "This card isn't saved yet", { reason: "SETUP_OPEN" });
  return withActor(deps.pool, own(owner.userId), async (tx) => {
    await store(tx, deps, owner, setup, body);
    return cardsView(tx, owner.userId, deps.clock.now());
  });
}
