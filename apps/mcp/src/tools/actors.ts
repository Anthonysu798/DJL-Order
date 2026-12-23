// Turns a Caller + tool arguments into the actor core expects (specs/06 §4). Linked callers with the right scope act as
// their DJL Order user; anyone else acts through a guest cart token, which proves exactly one cart. Failures are
// ToolRefusals with a fix_hint.
import type { Scope } from "@maple/auth";
import { cartActor, type CustomerActor, type LinkedUser } from "@maple/core";
import { AppError } from "@maple/contracts";
import { LIMITS } from "../limits/index.ts";
import type { ToolContext } from "./defineTool.ts";
import { ToolRefusal } from "./errors.ts";
import { enforceGuest } from "./limits.ts";

const LINK_HINT = "Ask the user to connect their DJL Order account, then call this tool again.";

export async function linkedUser(ctx: ToolContext): Promise<LinkedUser> {
  if (ctx.caller.kind !== "linked") throw new ToolRefusal("ACCOUNT_LINK_REQUIRED", "This needs a connected DJL Order account.", LINK_HINT);
  const user = await ctx.services.resolveUser(ctx.caller.subject);
  if (!user) throw new ToolRefusal("ACCOUNT_LINK_REQUIRED", "This DJL Order account cannot be used right now.", LINK_HINT);
  return user;
}

/** The linked user when the token carries `scope`; null for guests and for tokens without it (they act as guests). */
export async function scopedUser(ctx: ToolContext, scope: Scope): Promise<LinkedUser | null> {
  if (ctx.caller.kind !== "linked" || !ctx.caller.scopes.includes(scope)) return null;
  return linkedUser(ctx);
}

export interface CartRef {
  readonly cart_id: string;
  readonly cart_token?: string | undefined;
}

/** Linked users act on their own carts by id; whoever holds a cart's token acts on that one cart. */
export async function cartCustomer(ctx: ToolContext, ref: CartRef): Promise<CustomerActor> {
  const user = await scopedUser(ctx, "orders:write");
  if (!user && !ref.cart_token) {
    throw new ToolRefusal("NOT_FOUND", "Cart not found.", "Pass the cart_token that create_cart returned, or ask the user to connect their DJL Order account.");
  }
  try {
    return await cartActor(ctx.services.commerce, ref.cart_id, { userId: user?.userId ?? null, cartToken: ref.cart_token });
  } catch (error) {
    // Guessing cart ids or tokens is limited per IP (review M2); the miss itself still answers NOT_FOUND.
    if (error instanceof AppError && error.code === "NOT_FOUND") await enforceGuest(ctx, LIMITS.cartLookupFailures);
    throw error;
  }
}

/** Order tools: guests name the cart the order came from (with its token); linked users name the order. */
export async function orderCustomer(
  ctx: ToolContext, ref: { order_id?: string | undefined; cart_id?: string | undefined; cart_token?: string | undefined }, scope: Scope,
): Promise<{ actor: CustomerActor; lookup: { orderId: string } | { cartId: string } }> {
  if (ref.cart_id && ref.cart_token) {
    const actor = await cartActor(ctx.services.commerce, ref.cart_id, { userId: null, cartToken: ref.cart_token });
    return { actor, lookup: { cartId: ref.cart_id } };
  }
  const user = await scopedUser(ctx, scope);
  if (user && ref.order_id) return { actor: { kind: "user", userId: user.userId }, lookup: { orderId: ref.order_id } };
  if (!user && ref.order_id) throw new ToolRefusal("ACCOUNT_LINK_REQUIRED", "Looking up an order by id needs a connected DJL Order account.", LINK_HINT);
  throw new ToolRefusal("VALIDATION_FAILED", "Say which order.", "Pass order_id (connected accounts) or the cart_id and cart_token of the cart the order came from.");
}

export function actorLabel(actor: CustomerActor): string {
  return actor.kind === "user" ? `user:${actor.userId}` : `guest:${actor.cartId}`;
}
