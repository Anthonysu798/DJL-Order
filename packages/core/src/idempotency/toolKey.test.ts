import { describe, expect, it } from "vitest";
import { toolIdempotencyKey } from "./toolKey.ts";

describe("toolIdempotencyKey (06 §5, EC-025)", () => {
  const args = { cart_id: "c1", expected_revision: 3, operations: [{ op: "add", quantity: 1 }] };
  it("same call → same key, regardless of key order and the cart token", () => {
    const a = toolIdempotencyKey(undefined, "guest:c1", "update_cart", args, 3);
    const b = toolIdempotencyKey(undefined, "guest:c1", "update_cart", { operations: args.operations, cart_token: "t", expected_revision: 3, cart_id: "c1" }, 3);
    expect(a).toBe(b);
  });
  it("different actor, tool, args or revision → different key", () => {
    const base = toolIdempotencyKey(undefined, "guest:c1", "update_cart", args, 3);
    expect(toolIdempotencyKey(undefined, "guest:c2", "update_cart", args, 3)).not.toBe(base);
    expect(toolIdempotencyKey(undefined, "guest:c1", "reorder", args, 3)).not.toBe(base);
    expect(toolIdempotencyKey(undefined, "guest:c1", "update_cart", { ...args, expected_revision: 4 }, 4)).not.toBe(base);
  });
  it("a caller key is scoped to the actor", () => {
    expect(toolIdempotencyKey("my-key-123", "user:a", "reorder", {}, null)).not.toBe(toolIdempotencyKey("my-key-123", "user:b", "reorder", {}, null));
  });
});
