import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.ts";
import type { MenuContent } from "../catalog/index.ts";
import { applyCartOps, cartSubtotalCents } from "./applyCartOps.ts";
import { cleanCustomerText } from "./customerText.ts";
import { quoteLines } from "./quoteLines.ts";
import type { CartDraft, CartMenu, CartOp } from "./types.ts";

const opt = (stableKey: string, priceDeltaCents = 0, nestedGroupKey: string | null = null) => ({
  stableKey, name: stableKey, priceDeltaCents, isDefault: false, allergens: null, nestedGroupKey, sort: 0,
});
const CONTENT: MenuContent = {
  categories: [{ key: "tea", name: "Tea", sort: 0, availableWindows: null }],
  items: [
    { stableKey: "taro", categoryKey: "tea", name: "Taro Milk Tea", description: null, priceCents: 649, taxCategory: "BEVERAGE", imageUrl: null,
      dietaryTags: [], allergens: null, spiceLevel: null, maxQtyPerOrder: 10, groupKeys: ["size", "toppings"], sort: 0 },
    { stableKey: "mango", categoryKey: "tea", name: "Mango Slush", description: null, priceCents: 599, taxCategory: "BEVERAGE", imageUrl: null,
      dietaryTags: [], allergens: null, spiceLevel: null, maxQtyPerOrder: 99, groupKeys: [], sort: 1 },
  ],
  groups: [
    { stableKey: "size", name: "Size", minSelect: 1, maxSelect: 1, maxQtyPerOption: 1, options: [opt("regular"), opt("large", 100, "extra")] },
    { stableKey: "toppings", name: "Toppings", minSelect: 0, maxSelect: 3, maxQtyPerOption: 2, options: [opt("pearls", 75), opt("jelly", 75)] },
    { stableKey: "extra", name: "Large extras", minSelect: 1, maxSelect: 1, maxQtyPerOption: 1, options: [opt("ice-less"), opt("ice-more")] },
  ],
};
const menu = (over: Partial<CartMenu> = {}): CartMenu => ({ content: CONTENT, unavailableItems: new Set(), unavailableOptions: new Set(), ...over });
const EMPTY: CartDraft = { lines: [], fulfillment: null, kitchenNote: null };
const LIMITS = { maxOrderCents: 50_000n };
const ids = () => { let n = 0; return () => `line-${++n}`; };
const apply = (ops: CartOp[], cart = EMPTY, m = menu(), limits = LIMITS) => applyCartOps(cart, ops, m, limits, ids());
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof DomainError ? e.code : "OTHER"; } return "NONE"; };

const taroRegular: CartOp = { op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "size", optionKey: "regular", qty: 1 }] };

describe("applyCartOps", () => {
  it("CART-006: identical lines merge by summing quantity", () => {
    const { cart } = apply([taroRegular, taroRegular]);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]?.qty).toBe(2);
  });

  it("CART-006: different options or a different person stay separate lines", () => {
    const { cart } = apply([taroRegular, { ...taroRegular, forPerson: "Alex" } as CartOp,
      { op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "size", optionKey: "regular", qty: 1 }, { groupKey: "toppings", optionKey: "pearls", qty: 1 }] }]);
    expect(cart.lines).toHaveLength(3);
  });

  it("CART-004: one invalid op rejects the whole batch", () => {
    expect(code(() => apply([taroRegular, { op: "remove", lineId: "nope" }]))).toBe("LINE_NOT_FOUND");
  });

  it("CART-007: options must belong to the item's groups and respect max counts", () => {
    expect(code(() => apply([{ op: "add", itemKey: "mango", qty: 1, options: [{ groupKey: "size", optionKey: "large", qty: 1 }] }]))).toBe("INVALID_OPTION");
    expect(code(() => apply([{ op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "size", optionKey: "regular", qty: 1 }, { groupKey: "size", optionKey: "large", qty: 1 }] }]))).toBe("INVALID_OPTION");
    expect(code(() => apply([{ op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "toppings", optionKey: "pearls", qty: 3 }] }]))).toBe("INVALID_OPTION");
    expect(code(() => apply([{ op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "toppings", optionKey: "boba", qty: 1 }] }]))).toBe("INVALID_OPTION");
  });

  it("CART-007: a nested group is allowed once its parent option is chosen", () => {
    const { cart } = apply([{ op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "size", optionKey: "large", qty: 1 }, { groupKey: "extra", optionKey: "ice-less", qty: 1 }] }]);
    expect(cart.lines[0]?.options).toHaveLength(2);
    expect(code(() => apply([{ op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "extra", optionKey: "ice-less", qty: 1 }] }]))).toBe("INVALID_OPTION");
  });

  it("CART-008: sold-out items and options are refused at add time", () => {
    expect(code(() => apply([taroRegular], EMPTY, menu({ unavailableItems: new Set(["taro"]) })))).toBe("ITEM_UNAVAILABLE");
    expect(code(() => apply([taroRegular], EMPTY, menu({ unavailableOptions: new Set(["regular"]) })))).toBe("ITEM_UNAVAILABLE");
    expect(code(() => apply([{ op: "add", itemKey: "ghost", qty: 1, options: [] }]))).toBe("ITEM_UNAVAILABLE");
  });

  it("CART-013: quantity, line count and max order limits", () => {
    expect(code(() => apply([{ ...taroRegular, qty: 11 } as CartOp]))).toBe("CART_LIMIT");
    expect(code(() => apply([{ ...taroRegular, qty: 6 } as CartOp, { ...taroRegular, qty: 5 } as CartOp]))).toBe("CART_LIMIT");
    expect(code(() => apply([{ op: "add", itemKey: "mango", qty: 99, options: [] }]))).toBe("CART_LIMIT"); // 99 × 5.99 > $500
    const near = apply([{ op: "add", itemKey: "mango", qty: 76, options: [] }]);
    expect(near.warnings.map((w) => w.code)).toContain("NEAR_MAX_ORDER");
    const many = Array.from({ length: 50 }, (_, i): CartOp => ({ op: "add", itemKey: "mango", qty: 1, options: [], forPerson: `P${i}` }));
    expect(code(() => apply([...many, { op: "add", itemKey: "mango", qty: 1, options: [], forPerson: "one more" }], EMPTY, menu(), { maxOrderCents: 10_000_000n }))).toBe("CART_LIMIT");
  });

  it("set_quantity 0 removes; replace_options re-validates; fulfillment and note are cart-level", () => {
    const first = apply([taroRegular]);
    const id = first.cart.lines[0]?.id ?? "";
    expect(apply([{ op: "set_quantity", lineId: id, qty: 0 }], first.cart).cart.lines).toHaveLength(0);
    const swapped = apply([{ op: "replace_options", lineId: id, options: [{ groupKey: "size", optionKey: "large", qty: 1 }, { groupKey: "extra", optionKey: "ice-more", qty: 1 }] }], first.cart);
    expect(cartSubtotalCents(menu(), swapped.cart.lines)).toBe(749n);
    const meta = apply([{ op: "set_fulfillment", fulfillment: "PICKUP" }, { op: "set_kitchen_note", note: "No straws please" }], first.cart);
    expect(meta.cart.fulfillment).toBe("PICKUP");
    expect(meta.cart.kitchenNote).toBe("No straws please");
  });

  it("CART-014: notes lose links, emails and phone numbers, with a warning", () => {
    const { cart, warnings } = apply([{ op: "set_kitchen_note", note: "call me 416-555-0199 or see evil.example.com/x, a@b.co" }]);
    expect(cart.kitchenNote).toBe("call me or see");
    expect(warnings.map((w) => w.code)).toEqual(["NOTE_SANITIZED"]);
    expect(cleanCustomerText("  less ice  ", 140)).toEqual({ text: "less ice", changed: false });
    expect(cleanCustomerText("\u202Eevil\u200B", 140).changed).toBe(true);
  });
});

describe("quoteLines", () => {
  it("CART-007: missing required groups are listed per line, including nested groups", () => {
    const noSize = apply([{ op: "add", itemKey: "taro", qty: 1, options: [] }]).cart;
    try { quoteLines(menu(), noSize.lines); throw new Error("expected failure"); } catch (e) {
      expect(e instanceof DomainError && e.code).toBe("REQUIRED_OPTIONS_MISSING");
      expect(e instanceof DomainError && e.details).toEqual({ missing: [{ line_id: "line-1", group_key: "size" }] });
    }
    const largeNoExtra = apply([{ op: "add", itemKey: "taro", qty: 1, options: [{ groupKey: "size", optionKey: "large", qty: 1 }] }]).cart;
    expect(code(() => quoteLines(menu(), largeNoExtra.lines))).toBe("REQUIRED_OPTIONS_MISSING");
  });

  it("CART-008: an item sold out between add and quote fails ITEM_UNAVAILABLE with the line id", () => {
    const { cart } = apply([taroRegular]);
    expect(code(() => quoteLines(menu({ unavailableItems: new Set(["taro"]) }), cart.lines))).toBe("ITEM_UNAVAILABLE");
    expect(code(() => quoteLines(menu(), []))).toBe("CART_LIMIT");
  });

  it("produces pricing inputs with option deltas and a name snapshot", () => {
    const { cart } = apply([{ op: "add", itemKey: "taro", qty: 2, options: [{ groupKey: "size", optionKey: "regular", qty: 1 }, { groupKey: "toppings", optionKey: "pearls", qty: 2 }] }]);
    const out = quoteLines(menu(), cart.lines);
    expect(out.priced[0]).toMatchObject({ unitPriceCents: 649n, qty: 2, taxCategory: "BEVERAGE" });
    expect(out.priced[0]?.options).toEqual([{ priceDeltaCents: 0n, qty: 1 }, { priceDeltaCents: 75n, qty: 2 }]);
    expect(out.display[0]?.name).toBe("Taro Milk Tea");
  });
});
