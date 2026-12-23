// CART-004/006/007/013/014: apply a batch of edits atomically. Any invalid op throws and the caller keeps the old cart.
import { DomainError } from "../errors.ts";
import { sumCents, toJsonCents } from "../money/index.ts";
import { cleanCustomerText } from "./customerText.ts";
import { indexMenu, lineUnitCents, orderableItem, validateOptions, type MenuIndex } from "./menuIndex.ts";
import {
  FOR_PERSON_MAX, KITCHEN_NOTE_MAX, LINE_INSTRUCTIONS_MAX, MAX_CART_LINES, MAX_LINE_QTY,
  type CartDraft, type CartLimits, type CartLine, type CartMenu, type CartOp, type CartOptionPick, type CartWarning,
} from "./types.ts";

export interface ApplyCartOpsResult {
  readonly cart: CartDraft;
  readonly warnings: readonly CartWarning[];
}

interface Ctx {
  readonly index: MenuIndex;
  readonly newLineId: () => string;
  readonly warnings: CartWarning[];
}

function limit(which: "lines" | "quantity" | "max_order", details: Record<string, unknown> = {}): never {
  throw new DomainError("CART_LIMIT", `Cart limit reached: ${which}`, { limit: which, ...details });
}

function sortedPicks(picks: readonly CartOptionPick[]): CartOptionPick[] {
  return [...picks].sort((a, b) => `${a.groupKey}/${a.optionKey}`.localeCompare(`${b.groupKey}/${b.optionKey}`));
}

/** CART-006: same item, same options and quantities, same instructions, same person → one line. */
function sameLine(a: CartLine, b: Omit<CartLine, "id" | "qty">): boolean {
  const pa = sortedPicks(a.options);
  const pb = sortedPicks(b.options);
  return a.itemKey === b.itemKey && a.instructions === b.instructions && a.forPerson === b.forPerson
    && pa.length === pb.length && pa.every((p, i) => p.groupKey === pb[i]?.groupKey && p.optionKey === pb[i]?.optionKey && p.qty === pb[i]?.qty);
}

function checkQty(ctx: Ctx, itemKey: string, qty: number): void {
  const max = Math.min(MAX_LINE_QTY, ctx.index.items.get(itemKey)?.maxQtyPerOrder ?? MAX_LINE_QTY);
  if (!Number.isInteger(qty) || qty < 1 || qty > max) limit("quantity", { item_key: itemKey, max });
}

function cleanLineText(ctx: Ctx, raw: string | undefined, max: number, lineId: string): string | null {
  const cleaned = cleanCustomerText(raw, max);
  if (cleaned.changed) ctx.warnings.push({ code: "NOTE_SANITIZED", lineId });
  return cleaned.text;
}

function add(ctx: Ctx, lines: CartLine[], op: Extract<CartOp, { op: "add" }>): CartLine[] {
  const item = orderableItem(ctx.index, op.itemKey);
  validateOptions(ctx.index, item, op.options);
  const id = ctx.newLineId();
  const candidate = {
    itemKey: op.itemKey,
    options: sortedPicks(op.options),
    instructions: cleanLineText(ctx, op.instructions, LINE_INSTRUCTIONS_MAX, id),
    forPerson: cleanLineText(ctx, op.forPerson, FOR_PERSON_MAX, id),
  };
  const existing = lines.find((l) => sameLine(l, candidate));
  if (existing) {
    checkQty(ctx, op.itemKey, existing.qty + op.qty);
    return lines.map((l) => (l === existing ? { ...l, qty: l.qty + op.qty } : l));
  }
  checkQty(ctx, op.itemKey, op.qty);
  if (lines.length >= MAX_CART_LINES) limit("lines", { max: MAX_CART_LINES });
  return [...lines, { id, qty: op.qty, ...candidate }];
}

function findLine(lines: readonly CartLine[], lineId: string): CartLine {
  const line = lines.find((l) => l.id === lineId);
  if (!line) throw new DomainError("LINE_NOT_FOUND", "That cart line does not exist", { line_id: lineId });
  return line;
}

function applyOne(ctx: Ctx, cart: CartDraft, op: CartOp): CartDraft {
  switch (op.op) {
    case "add":
      return { ...cart, lines: add(ctx, [...cart.lines], op) };
    case "set_quantity": {
      const line = findLine(cart.lines, op.lineId);
      if (op.qty === 0) return { ...cart, lines: cart.lines.filter((l) => l !== line) };
      checkQty(ctx, line.itemKey, op.qty);
      return { ...cart, lines: cart.lines.map((l) => (l === line ? { ...l, qty: op.qty } : l)) };
    }
    case "replace_options": {
      const line = findLine(cart.lines, op.lineId);
      validateOptions(ctx.index, orderableItem(ctx.index, line.itemKey), op.options);
      return { ...cart, lines: cart.lines.map((l) => (l === line ? { ...l, options: sortedPicks(op.options) } : l)) };
    }
    case "remove": {
      const line = findLine(cart.lines, op.lineId);
      return { ...cart, lines: cart.lines.filter((l) => l !== line) };
    }
    case "set_fulfillment":
      return { ...cart, fulfillment: op.fulfillment };
    case "set_kitchen_note": {
      const cleaned = cleanCustomerText(op.note, KITCHEN_NOTE_MAX);
      if (cleaned.changed) ctx.warnings.push({ code: "NOTE_SANITIZED" });
      return { ...cart, kitchenNote: cleaned.text };
    }
  }
}

/** Food subtotal of the cart at current menu prices (lines whose item vanished count as 0). */
export function cartSubtotalCents(menu: CartMenu, lines: readonly CartLine[]): bigint {
  const index = indexMenu(menu);
  return sumCents(lines.map((l) => lineUnitCents(index, l.itemKey, l.options) * BigInt(l.qty)));
}

export function applyCartOps(
  cart: CartDraft, ops: readonly CartOp[], menu: CartMenu, limits: CartLimits, newLineId: () => string,
): ApplyCartOpsResult {
  if (ops.length === 0) throw new DomainError("CART_LIMIT", "A batch needs at least one operation", { limit: "operations" });
  const ctx: Ctx = { index: indexMenu(menu), newLineId, warnings: [] };
  let next = cart;
  for (const op of ops) next = applyOne(ctx, next, op);
  const subtotal = cartSubtotalCents(menu, next.lines);
  if (subtotal > limits.maxOrderCents) limit("max_order", { max_order_cents: toJsonCents(limits.maxOrderCents) });
  if (subtotal * 10n >= limits.maxOrderCents * 9n) ctx.warnings.push({ code: "NEAR_MAX_ORDER" });
  return { cart: next, warnings: ctx.warnings };
}
