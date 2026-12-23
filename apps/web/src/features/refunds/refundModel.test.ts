import { describe, expect, it } from "vitest";
import { amountIsWrong, centsFrom, NOTHING_PICKED, wantFrom } from "./refundModel.ts";

const A = "00000000-0000-7000-8000-00000000000a";
const B = "00000000-0000-7000-8000-00000000000b";
const order = { left_cents: 1693, items: [{ order_item_id: A, name: "Milk tea", quantity_left: 2 }, { order_item_id: B, name: "Popcorn chicken", quantity_left: 1 }] };

describe("typed refund amounts", () => {
  it.each([["12.50", 1250], ["12,5", 1250], ["$12", 1200], ["12,50 $", 1250], ["0.29", 29], ["1.15", 115]])("%s is %i cents", (text, cents) => { expect(centsFrom(text)).toBe(cents); });
  it.each(["", "0", "0.00", "-5", "1.234", "1e3", "12.", "twelve", "1 000", "9999999"])("%s is not an amount", (text) => { expect(centsFrom(text)).toBeNull(); });
  it("never asks for more than is left", () => {
    expect(wantFrom({ mode: "amount", quantities: {}, amount: "16.93" }, order)).toEqual({ amount_cents: 1693 });
    const over = { mode: "amount", quantities: {}, amount: "16.94" } as const;
    expect(wantFrom(over, order)).toBeNull();
    expect(amountIsWrong(over, order)).toBe(true);
    expect(amountIsWrong({ ...over, amount: " " }, order)).toBe(false); // empty is unfinished, not wrong
  });
});

describe("picked items", () => {
  it("sends only what was picked, capped at what is left after a reload", () => {
    expect(wantFrom(NOTHING_PICKED, order)).toBeNull();
    expect(wantFrom({ mode: "items", quantities: { [A]: 5, [B]: 0, gone: 1 }, amount: "3" }, order)).toEqual({ lines: [{ order_item_id: A, quantity: 2 }] });
  });
});
