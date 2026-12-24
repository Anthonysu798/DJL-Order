import { describe, expect, it } from "vitest";
import {
  createActionKeys, formatTaxRate, holdRemainingMs, holdState, pollOutcome, pollPhase, readFragmentKey, shortOrderRef, uncertainOutcome,
} from "./checkoutModel.ts";

const KEY = "A".repeat(20) + "b_-" + "9".repeat(20);

describe("readFragmentKey (03 §5.1)", () => {
  it("reads a well-formed key", () => {
    expect(readFragmentKey(`#k=${KEY}`)).toBe(KEY);
    expect(readFragmentKey(`#x=1&k=${KEY}`)).toBe(KEY);
  });
  it("rejects missing or malformed keys", () => {
    expect(readFragmentKey("")).toBeNull();
    expect(readFragmentKey("#")).toBeNull();
    expect(readFragmentKey("#k=short")).toBeNull();
    expect(readFragmentKey(`#k=${KEY}x`)).toBeNull();
    expect(readFragmentKey(`#k=${KEY.slice(1)}!`)).toBeNull();
  });
});

describe("price hold countdown (CHK-004)", () => {
  const at = "2026-12-20T18:00:00.000Z";
  const t = Date.parse(at);
  it("shows only in the last five minutes and ends at zero", () => {
    expect(holdState(holdRemainingMs(at, t - 10 * 60_000))).toBe("hidden");
    expect(holdState(holdRemainingMs(at, t - 5 * 60_000))).toBe("visible");
    expect(holdState(holdRemainingMs(at, t - 1))).toBe("visible");
    expect(holdState(holdRemainingMs(at, t))).toBe("ended");
    expect(holdRemainingMs(at, t + 5000)).toBe(0);
  });
});

describe("confirmation polling (03 §5.2 step 6)", () => {
  it("moves from sending to slow at 15 s and to support at 2 min", () => {
    expect(pollPhase(0)).toBe("sending");
    expect(pollPhase(14_999)).toBe("sending");
    expect(pollPhase(15_000)).toBe("slow");
    expect(pollPhase(119_999)).toBe("slow");
    expect(pollPhase(120_000)).toBe("support");
  });
  it("EC-071: offers to pay again only after the provider keeps saying unpaid; not knowing is never a no", () => {
    expect(uncertainOutcome(true, 0)).toBe("paid");
    expect(uncertainOutcome(false, 7_999)).toBe("waiting");
    expect(uncertainOutcome(false, 8_000)).toBe("unpaid");
    expect(uncertainOutcome(undefined, 60_000)).toBe("waiting");
  });
});

describe("pollOutcome", () => {
  it("EC-243: a checkout closed after the bank said yes stops the wait at once, because no order can follow", () => {
    expect(pollOutcome({ status: "ABANDONED" }, false, 0)).toBe("unpaid");
    expect(pollOutcome({ status: "ABANDONED", payment_received: true }, true, 0)).toBe("unpaid");
    expect(pollOutcome({ status: "EXPIRED" }, false, 0)).toBe("unpaid");
  });
  it("EC-071: while the checkout awaits its payment nothing is called unpaid too early", () => {
    expect(pollOutcome({ status: "AWAITING_PAYMENT" }, false, 60_000)).toBe("waiting");
    expect(pollOutcome({ status: "AWAITING_PAYMENT", payment_received: true }, true, 0)).toBe("paid");
    expect(pollOutcome({ status: "COMPLETED" }, false, 0)).toBe("waiting");
  });
});

describe("labels", () => {
  it("formats tax rates from parts per million", () => {
    expect(formatTaxRate(130_000, "en-CA")).toBe("13%");
    expect(formatTaxRate(50_000, "en-CA")).toBe("5%");
    expect(formatTaxRate(99_750, "en-CA")).toBe("9.975%");
    expect(formatTaxRate(130_000, "fr-CA").replace(/\s/g, " ")).toBe("13 %");
  });
  it("shortens order ids", () => {
    expect(shortOrderRef("01940f6e-7c2a-7b3d-9e1f-2a3b4c3f9a1c")).toBe("3F9-A1C");
  });
});

describe("createActionKeys (UX-006-3)", () => {
  it("reuses a key for a retried action and issues a new one after it settles", () => {
    let n = 0;
    const keys = createActionKeys(() => `k${++n}`);
    expect(keys.keyFor("pay:q1")).toBe("k1");
    expect(keys.keyFor("pay:q1")).toBe("k1");
    expect(keys.keyFor("pay:q2")).toBe("k2");
    keys.settle("pay:q1");
    expect(keys.keyFor("pay:q1")).toBe("k3");
  });
});
