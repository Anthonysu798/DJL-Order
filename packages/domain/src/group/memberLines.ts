// What a friend in a group order may do to the cart (03 CART-015). The rules are those of an ordinary cart, run on the
// friend's own lines alone: a line of somebody else simply does not exist here, so it can't be changed, merged into or
// probed. The cart as a whole keeps its limits (50 lines, the store's maximum).
import { applyCartOps, cartSubtotalCents, MAX_CART_LINES, type CartLine, type CartMenu, type CartOp, type CartWarning } from "../cart/index.ts";
import { DomainError } from "../errors.ts";
import { toJsonCents, type Cents } from "../money/index.ts";

/** Without a name: whose line it is comes from the caller's own record of the member, never from the request. */
export type MemberOp =
  | Omit<Extract<CartOp, { op: "add" }>, "forPerson">
  | Extract<CartOp, { op: "set_quantity" | "replace_options" | "remove" }>;

export interface MemberEdit {
  readonly own: readonly CartLine[];
  readonly others: readonly CartLine[];
  readonly name: string;
  readonly ops: readonly MemberOp[];
  readonly menu: CartMenu;
  readonly maxOrderCents: Cents;
  /** Food per person before tax; null = none. */
  readonly personLimitCents: Cents | null;
  readonly newLineId: () => string;
}

export interface MemberEditResult { readonly own: readonly CartLine[]; readonly warnings: readonly CartWarning[] }

function refuse(limit: "lines" | "max_order" | "person", message: string, details: Record<string, unknown>): never {
  throw new DomainError("CART_LIMIT", message, { limit, ...details });
}

export function applyMemberOps(e: MemberEdit): MemberEditResult {
  // The store's maximum counts everybody's food, so it is checked below and not on this part of the cart.
  const applied = applyCartOps({ lines: e.own, fulfillment: null, kitchenNote: null }, e.ops.map((op): CartOp => (op.op === "add" ? { ...op, forPerson: e.name } : op)),
    e.menu, { maxOrderCents: BigInt(Number.MAX_SAFE_INTEGER) }, e.newLineId);
  const own = applied.cart.lines;
  const before = cartSubtotalCents(e.menu, e.own);
  const after = cartSubtotalCents(e.menu, own);
  // Somebody over a limit that was lowered later can always take food off.
  if (own.length > e.own.length && own.length + e.others.length > MAX_CART_LINES) refuse("lines", "This group order is full", { max: MAX_CART_LINES });
  if (after > before) {
    if (e.personLimitCents !== null && after > e.personLimitCents) refuse("person", "That is over the limit per person", { limit_cents: toJsonCents(e.personLimitCents) });
    if (after + cartSubtotalCents(e.menu, e.others) > e.maxOrderCents) refuse("max_order", "The whole order is over this restaurant's maximum", { max_order_cents: toJsonCents(e.maxOrderCents) });
  }
  return { own, warnings: applied.warnings };
}
