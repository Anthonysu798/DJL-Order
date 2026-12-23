// Resolves who is acting on a cart (06 §4, AGENTS §5 tenancy). A signed-in customer acts as themself; a guest proves
// one cart with its 256-bit token, compared as a peppered HMAC inside a definer function. Anything else is NOT_FOUND.
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import { customerDbContext, tokenHash, UUID_RE, type CommerceDeps, type CustomerActor } from "./deps.ts";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export async function cartActor(
  deps: Pick<CommerceDeps, "pool" | "tokenPepper" | "clock">, cartId: string, who: { userId: string | null; cartToken: string | undefined },
): Promise<CustomerActor> {
  if (!UUID_RE.test(cartId)) throw new AppError("NOT_FOUND", "Cart not found");
  if (who.cartToken && TOKEN_RE.test(who.cartToken)) {
    const args = [cartId, tokenHash(deps.tokenPepper, "cart", who.cartToken), deps.clock.now()];
    // CART-012, EC-033: signed in and holding the guest's token → the cart is theirs from this request on.
    if (who.userId) {
      const user: CustomerActor = { kind: "user", userId: who.userId };
      const claimed = await withActor(deps.pool, customerDbContext(user), async (tx) =>
        (await tx.query<{ ok: boolean }>("SELECT claim_guest_cart($1, $2, $3) AS ok", args)).rows[0]?.ok ?? false);
      if (claimed) return user;
    }
    const found = await withActor(deps.pool, { kind: "anonymous" }, async (tx) =>
      (await tx.query<{ id: string | null }>("SELECT guest_cart_for_token($1, $2, $3) AS id", args)).rows[0]?.id ?? null);
    if (found) return { kind: "guest_cart", cartId: found };
  }
  if (who.userId) return { kind: "user", userId: who.userId }; // RLS still decides whether this user owns the cart
  throw new AppError("NOT_FOUND", "Cart not found");
}
