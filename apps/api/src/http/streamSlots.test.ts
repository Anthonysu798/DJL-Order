import { describe, expect, it } from "vitest";
import { createStreamSlots } from "./streamSlots.ts";

describe("stream slots (security review M1)", () => {
  it("caps per user and per store, and frees a slot once on release", () => {
    const slots = createStreamSlots({ perUser: 2, perStore: 3 });
    const a = slots.acquire("u1", "s1");
    const b = slots.acquire("u1", "s1");
    expect(slots.acquire("u1", "s1")).toBeNull();
    expect(slots.acquire("u2", "s1")).not.toBeNull();
    expect(slots.acquire("u3", "s1")).toBeNull();
    a?.();
    a?.();
    expect(slots.acquire("u1", "s1")).not.toBeNull(); // the double release freed exactly one slot
    expect(slots.acquire("u5", "s1")).toBeNull(); // store full: b, u2, u1
    b?.();
    expect(slots.acquire("u4", "s1")).not.toBeNull();
  });
});
