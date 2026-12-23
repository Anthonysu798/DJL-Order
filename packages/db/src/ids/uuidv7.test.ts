import { describe, expect, it } from "vitest";
import { fromPublicId, toPublicId, uuidv7 } from "./uuidv7.ts";

describe("uuidv7", () => {
  it("has version 7, RFC variant and sorts by time", () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });

  it("round-trips public ids and rejects the wrong kind or junk", () => {
    const id = uuidv7();
    const pub = toPublicId("order", id);
    expect(pub.startsWith("ord_")).toBe(true);
    expect(fromPublicId("order", pub)).toBe(id);
    expect(fromPublicId("cart", pub)).toBeNull();
    expect(fromPublicId("order", "ord_../../etc")).toBeNull();
  });
});
