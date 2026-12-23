import { describe, expect, it } from "vitest";
import { readTrackingToken, trackingToken } from "./trackingToken.ts";

const pepper = Buffer.alloc(32, 3);
const ORDER = "01890a5d-ac96-774b-bcce-b302099a8057";
const CART = "01890a5d-ac96-774b-bcce-b302099a0001";

describe("tracking token (W3.4)", () => {
  it("round-trips to the cart id for its own order only", () => {
    const t = trackingToken(pepper, ORDER, CART);
    expect(readTrackingToken(pepper, ORDER, t)).toBe(CART);
    expect(readTrackingToken(pepper, "01890a5d-ac96-774b-bcce-b302099a8058", t)).toBeNull();
    expect(readTrackingToken(Buffer.alloc(32, 4), ORDER, t)).toBeNull();
  });

  it("a token pointing at another cart does not verify", () => {
    const t = trackingToken(pepper, ORDER, CART);
    const forged = `${"01890a5dac96774bbcceb302099a0002"}.${t.split(".")[1]}`;
    expect(readTrackingToken(pepper, ORDER, forged)).toBeNull();
    expect(readTrackingToken(pepper, ORDER, "nonsense")).toBeNull();
  });
});
