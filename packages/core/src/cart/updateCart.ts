// GET/PATCH /v1/carts/{id} (03 §6). CART-004: one atomic batch per request, revision +1 on success.
// CART-005: a stale expected_revision → 409 REVISION_CONFLICT carrying the current cart, so the caller can re-apply.
import { AppError, type CartOperation, type CartView, type UpdateCartBody } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import { applyCartOps, nextCartRevision, type CartOp } from "@maple/domain";
import { IDEMPOTENCY_TTL_MS, withIdempotency } from "../idempotency/index.ts";
import { loadCart, saveCart, setCartCutlery, type CartRecord } from "./cartRows.ts";
import { cartView, priceChanges } from "./cartView.ts";
import { GUEST_CART_IDLE_MS, GUEST_CART_MAX_MS, USER_CART_TTL_MS } from "./createCart.ts";
import { actorKey, customerDbContext, type CommerceDeps, type CustomerActor } from "./deps.ts";
import { mappingDomainErrors } from "./domainErrors.ts";
import { loadCartMenu, loadStore } from "./storeContext.ts";

function toDomainOp(op: CartOperation): CartOp {
  const picks = (options: readonly { group_key: string; option_key: string; quantity: number }[]) =>
    options.map((o) => ({ groupKey: o.group_key, optionKey: o.option_key, qty: o.quantity }));
  switch (op.op) {
    case "add":
      return {
        op: "add", itemKey: op.item_key, qty: op.quantity, options: picks(op.options),
        ...(op.special_instructions === undefined ? {} : { instructions: op.special_instructions }),
        ...(op.for_person === undefined ? {} : { forPerson: op.for_person }),
      };
    case "set_quantity": return { op: "set_quantity", lineId: op.line_id, qty: op.quantity };
    case "replace_options": return { op: "replace_options", lineId: op.line_id, options: picks(op.options) };
    case "remove": return { op: "remove", lineId: op.line_id };
    case "set_fulfillment": return { op: "set_fulfillment", fulfillment: op.fulfillment };
    case "set_kitchen_note": return { op: "set_kitchen_note", note: op.note };
  }
}

/** CART-010: guests slide 2 h idle up to 6 h after creation; signed-in carts slide 7 days. Never sooner than it was: a
 *  group order keeps its cart until its friends have chosen and there was time to pay (CART-015). */
export function nextCartExpiry(cart: CartRecord, now: Date): Date {
  const next = cart.userId ? now.getTime() + USER_CART_TTL_MS : Math.min(now.getTime() + GUEST_CART_IDLE_MS, cart.createdAt.getTime() + GUEST_CART_MAX_MS);
  return new Date(Math.max(next, cart.expiresAt.getTime()));
}

export function assertCartLive(cart: CartRecord, now: Date): void {
  if (cart.status === "OPEN" && cart.expiresAt <= now) throw new AppError("NOT_FOUND", "Cart not found"); // expired, job not run yet
}

/** 06 §4: a guest's token ends with the cart. Notes on dishes can be about somebody's health, so a cart whose time is up, or
 *  that became an order, no longer opens with it (RT-022). The order's own status keeps working for its 24 hours. */
function assertGuestMayRead(cart: CartRecord, now: Date): void {
  if (cart.status === "CONVERTED" || cart.status === "EXPIRED" || (cart.status === "OPEN" && cart.expiresAt <= now)) throw new AppError("NOT_FOUND", "Cart not found");
}

export async function getCart(deps: CommerceDeps, actor: CustomerActor, cartId: string): Promise<CartView> {
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const cart = await loadCart(tx, cartId);
    if (actor.kind === "guest_cart") assertGuestMayRead(cart, now);
    const store = await loadStore(tx, { id: cart.storeId }, now, "ANY");
    const { menu } = await loadCartMenu(tx, store, now);
    return cartView(cart, store, menu);
  });
}

export interface UpdateCartInput {
  readonly cartId: string;
  readonly body: UpdateCartBody;
  readonly idempotencyKey: string;
}

/** S7: only the cutlery answer. It takes no part in the revision, so an open price stays valid, also at checkout. The
 *  same answer twice changes nothing, which is why it needs no replay record. */
async function updateCutlery(deps: CommerceDeps, actor: CustomerActor, cartId: string, cutlery: boolean): Promise<CartView> {
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    assertCartLive(await loadCart(tx, cartId, true), now);
    await setCartCutlery(tx, cartId, cutlery, now);
    const cart = await loadCart(tx, cartId);
    const store = await loadStore(tx, { id: cart.storeId }, now, "ANY");
    return cartView(cart, store, (await loadCartMenu(tx, store, now)).menu);
  });
}

export async function updateCart(deps: CommerceDeps, actor: CustomerActor, input: UpdateCartInput): Promise<CartView> {
  const { operations, cutlery } = input.body;
  if (operations) return changeLines(deps, actor, input, operations);
  if (cutlery === undefined) throw new AppError("VALIDATION_FAILED", "Send operations, cutlery or both", { field: "operations" });
  return updateCutlery(deps, actor, input.cartId, cutlery);
}

async function changeLines(deps: CommerceDeps, actor: CustomerActor, input: UpdateCartInput, operations: readonly CartOperation[]): Promise<CartView> {
  const now = deps.clock.now();
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const run = async () => {
      const cart = await loadCart(tx, input.cartId, true);
      assertCartLive(cart, now);
      const store = await loadStore(tx, { id: cart.storeId }, now, "ANY");
      const context = await loadCartMenu(tx, store, now);
      const { menu } = context;
      if (cart.revision !== input.body.expected_revision) {
        throw new AppError("REVISION_CONFLICT", "The cart changed since you last read it", { cart: cartView(cart, store, menu) });
      }
      const revision = await mappingDomainErrors(async () => nextCartRevision(cart.status, cart.revision));
      const applied = await mappingDomainErrors(async () => applyCartOps(
        cart.draft, operations.map(toDomainOp), menu, { maxOrderCents: store.maxOrderCents }, () => uuidv7(now.getTime())));
      if (applied.cart.fulfillment === "DELIVERY" && !store.acceptsDelivery) {
        throw new AppError("FULFILLMENT_UNAVAILABLE", "This store does not deliver", { fulfillment: "DELIVERY" });
      }
      if (applied.cart.fulfillment === "PICKUP" && !store.acceptsPickup) {
        throw new AppError("FULFILLMENT_UNAVAILABLE", "This store does not offer pickup", { fulfillment: "PICKUP" });
      }
      const expiresAt = nextCartExpiry(cart, now);
      await saveCart(tx, {
        cartId: cart.id, revision, menuVersionId: store.activeMenuVersionId, expiresAt, draft: applied.cart, context, now,
      });
      if (input.body.cutlery !== undefined) await setCartCutlery(tx, cart.id, input.body.cutlery, now);
      const saved = await loadCart(tx, cart.id);
      return { status: 200, body: cartView(saved, store, menu, [...applied.warnings, ...priceChanges(cart, menu).filter((w) => saved.seenUnitCents.has(w.lineId))]) };
    };
    const result = await withIdempotency(tx, {
      actorKey: actorKey(actor), operation: `cart.update:${input.cartId}`, key: input.idempotencyKey,
      request: input.body, ttlMs: IDEMPOTENCY_TTL_MS.DEFAULT, now,
    }, run);
    return result.body;
  });
}
