// specs/01 §5 invariants as property tests: hundreds of random, reproducible scenarios per property (seeded; a failure
// prints its seed). Invariants that live in the database (1, 6 unique indexes; 8, 9 transactions) are also covered
// by packages/db integration tests; here we prove the domain never *asks* for a violating state.
import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.ts";
import { forAll, type Rng } from "../property/index.ts";
import { CA_2026_12_1, type MenuTaxCategory, type Province } from "../tax/index.ts";
import { priceCart } from "../pricing/index.ts";
import { closeCart, convertCart, lockCart, nextCartRevision, unlockCart, type CartStatus } from "./cart.ts";
import { completeCheckout } from "./checkout.ts";
import { applyDeliveryEvent, DELIVERY_TERMINAL, type DeliveryStatus } from "./delivery.ts";
import { canTransition } from "./machine.ts";
import { transitionOrder, type Actor, type OrderStatus, type TransitionResult } from "./orderTransitions.ts";
import { assertCaptureAmount } from "./payment.ts";
import { deriveRefundDimension, REFUND_DIMENSION_MACHINE, reserveRefund, settleRefund, type RefundLedger } from "./refund.ts";

const RUNS = 400;
const attempt = <T>(fn: () => T): T | DomainError => {
  try {
    return fn();
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
};

describe("invariants 4 + 5: captured ≤ authorized; succeeded + pending refunds ≤ captured", () => {
  it("holds for random capture and refund sequences, and the refund dimension only moves along §4.3 edges", () => {
    forAll(RUNS, (r) => {
      const authorized = r.bigint(100n, 50_000n);
      const captured = assertCaptureAmount(authorized, r.bigint(1n, authorized));
      let ledger: RefundLedger = { capturedCents: captured, refundedCents: 0n, pendingCents: 0n };
      const pending: bigint[] = [];
      let dimension = deriveRefundDimension(ledger);
      for (let step = 0; step < r.int(1, 12); step++) {
        if (pending.length > 0 && r.bool(0.5)) {
          const amount = pending.splice(r.int(0, pending.length - 1), 1)[0] ?? 0n;
          ledger = settleRefund(ledger, amount, r.pick(["SUCCEEDED", "FAILED", "REJECTED"] as const));
        } else {
          const amount = r.bigint(1n, captured);
          const fits = ledger.refundedCents + ledger.pendingCents + amount <= captured;
          const result = attempt(() => reserveRefund({ ...ledger, amountCents: amount, paymentStatus: "CAPTURED", openDispute: false }));
          expect(result instanceof DomainError).toBe(!fits); // rejects exactly the over-refunds
          if (!(result instanceof DomainError)) { ledger = result; pending.push(amount); }
        }
        expect(ledger.refundedCents + ledger.pendingCents).toBeLessThanOrEqual(ledger.capturedCents);
        expect(ledger.capturedCents).toBeLessThanOrEqual(authorized);
        const next = deriveRefundDimension(ledger);
        if (next !== dimension) expect(canTransition(REFUND_DIMENSION_MACHINE, dimension, next), `${dimension}→${next}`).toBe(true);
        dimension = next;
      }
    });
  });
});

const ORDER_STATUSES: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "COMPLETED", "REJECTED", "EXPIRED", "CANCELED"];
const ACTORS: Actor[] = ["CUSTOMER", "MERCHANT", "POS", "COURIER", "SYSTEM", "SUPPORT"];

describe("ADR-007: capture only after accept, void only before; never both", () => {
  it("holds on random walks through the order machine", () => {
    forAll(RUNS, (r) => {
      const fulfillment = r.pick(["PICKUP", "DELIVERY"] as const);
      const deadline = new Date("2026-12-21T18:03:00Z");
      let status: OrderStatus = "PLACED";
      const effects: string[] = [];
      for (let step = 0; step < 40; step++) {
        const from: OrderStatus = status;
        const now = r.bool(0.2) ? deadline : new Date("2026-12-21T18:01:00Z");
        const result: TransitionResult | DomainError = attempt(() => transitionOrder({
          from, to: r.pick(ORDER_STATUSES), actor: r.pick(ACTORS), fulfillment, now, acceptDeadlineAt: deadline,
          paymentAuthorized: r.bool(0.9), ...(r.bool(0.8) ? { reason: "x" } : {}),
        }));
        if (result instanceof DomainError) continue;
        if (result.effects.includes("VOID_PAYMENT")) expect(from).toBe("PLACED");
        if (result.effects.includes("CAPTURE_PAYMENT")) expect(result.status).toBe("ACCEPTED");
        effects.push(...result.effects);
        status = result.status;
      }
      const captures = effects.filter((e) => e === "CAPTURE_PAYMENT").length;
      const voids = effects.filter((e) => e === "VOID_PAYMENT").length;
      expect(captures + voids).toBeLessThanOrEqual(1);
    });
  });
});

const PROGRESS: DeliveryStatus[] = ["REQUESTED", "ASSIGNED", "AT_PICKUP", "PICKED_UP", "AT_DROPOFF", "DELIVERED"];

describe("delivery events are monotonic whatever order they arrive in", () => {
  it("never moves backwards, sticks once terminal, and ends DELIVERED when that event arrives without failures", () => {
    forAll(RUNS, (r) => {
      const path = PROGRESS.filter((s, i) => i === 0 || s === "DELIVERED" || r.bool(0.7));
      const failure = r.bool(0.3) ? [r.pick(["CANCELED", "FAILED"] as const)] : [];
      const events = r.shuffle([...path.slice(1), ...failure, ...(r.bool(0.3) ? [r.pick(path)] : [])]);
      let status: DeliveryStatus = "REQUESTED";
      for (const event of events) {
        const before = status;
        status = applyDeliveryEvent(status, event).status;
        if (DELIVERY_TERMINAL.includes(before)) expect(status).toBe(before);
        if (PROGRESS.includes(before) && PROGRESS.includes(status)) expect(PROGRESS.indexOf(status)).toBeGreaterThanOrEqual(PROGRESS.indexOf(before));
      }
      expect(DELIVERY_TERMINAL).toContain(status);
      if (failure.length === 0) expect(status).toBe("DELIVERED");
    });
  });
});

describe("invariants 1 + 2: a cart becomes at most one order; only OPEN carts change", () => {
  it("holds on random cart operations", () => {
    forAll(RUNS, (r: Rng) => {
      let status: CartStatus = "OPEN";
      let revision = 0;
      let conversions = 0;
      for (let step = 0; step < 30; step++) {
        const before = status;
        const op = r.pick(["edit", "lock", "unlock", "convert", "close"] as const);
        const result = attempt((): CartStatus | number => {
          switch (op) {
            case "edit": return nextCartRevision(status, revision);
            case "lock": return lockCart(status);
            case "unlock": return unlockCart(status, r.pick(["OPEN", "AWAITING_PAYMENT", "EXPIRED", "ABANDONED", "SUPERSEDED", "COMPLETED"] as const),
              r.pick([null, "requires_payment_method", "requires_capture"] as const));
            case "convert": return convertCart(status);
            case "close": return closeCart(status, r.pick(["ABANDONED", "EXPIRED"] as const));
          }
        });
        if (result instanceof DomainError) continue;
        if (typeof result === "number") {
          expect(before).toBe("OPEN");
          expect(result).toBe(revision + 1);
          revision = result;
        } else {
          status = result;
          if (status === "CONVERTED") conversions++;
        }
      }
      expect(conversions).toBeLessThanOrEqual(1);
    });
  });
});

describe("invariant 3: checkout completes only on an exact CAD authorization on the store's account", () => {
  it("completes iff every field matches", () => {
    forAll(RUNS, (r) => {
      const total = r.bigint(100n, 99_999n);
      const seen = {
        piStatus: r.pick(["requires_capture", "requires_capture", "succeeded", "processing"]),
        amountCents: r.bool(0.7) ? total : total + r.pick([-1n, 1n, 100n]),
        currency: r.pick(["CAD", "cad", "USD"]),
        accountId: r.bool(0.8) ? "acct_store" : "acct_other",
      };
      const ok = seen.piStatus === "requires_capture" && seen.amountCents === total && seen.currency !== "USD" && seen.accountId === "acct_store";
      const result = attempt(() => completeCheckout("AWAITING_PAYMENT", seen, { quoteTotalCents: total, storeAccountId: "acct_store" }));
      expect(result).toBe(ok ? "COMPLETED" : result);
      expect(result instanceof DomainError).toBe(!ok);
    });
  });
});

const PROVINCES: Province[] = ["ON", "QC", "BC", "AB", "NS"];
const CATEGORIES: MenuTaxCategory[] = ["PREPARED_FOOD", "BEVERAGE", "ZERO_RATED_GROCERY"];

describe("invariant 7 support: quote arithmetic is exact and non-negative", () => {
  it("total = subtotal − discount + fees + tax + tip, in integer cents, for random carts", () => {
    let priced = 0;
    forAll(RUNS, (r) => {
      const lines = Array.from({ length: r.int(1, 6) }, (_, i) => ({
        lineId: `l${i}`, unitPriceCents: r.bigint(0n, 5_000n), qty: r.int(1, 5), taxCategory: r.pick(CATEGORIES),
        options: r.bool(0.4) ? [{ priceDeltaCents: r.bigint(0n, 300n), qty: r.int(1, 2) }] : [],
      }));
      const delivery = r.bool(0.5);
      const input = {
        lines, taxRules: CA_2026_12_1, province: r.pick(PROVINCES),
        feePolicy: { payer: r.pick(["CUSTOMER", "MERCHANT"] as const), amountCents: r.bigint(0n, 300n) },
        fulfillment: delivery ? ("DELIVERY" as const) : ("PICKUP" as const),
        ...(delivery ? { delivery: { customerFeeCents: r.bigint(0n, 1_500n), mode: r.pick(["PLATFORM_COURIER_API", "MERCHANT_DRIVERS"] as const) } } : {}),
        ...(r.bool(0.5) ? { tip: r.bool(0.5) ? { amountCents: r.bigint(0n, 2_000n) } : { percent: r.pick([0, 10, 15, 18]) } } : {}),
        ...(r.bool(0.3) ? { discountCents: r.bigint(0n, 2_000n) } : {}),
      };
      const q = attempt(() => priceCart(input));
      if (q instanceof DomainError) return; // refused inputs (e.g. discount larger than food) are fine
      priced++;
      const parts = [q.subtotalCents, q.discountCents, q.serviceFeeCents, q.deliveryFeeCents, q.taxCents, q.tipCents, q.totalCents, q.applicationFeeCents];
      for (const p of parts) expect(p >= 0n, `negative amount in ${JSON.stringify(parts.map(String))}`).toBe(true);
      expect(q.discountCents).toBeLessThanOrEqual(q.subtotalCents);
      expect(q.totalCents).toBe(q.subtotalCents - q.discountCents + q.serviceFeeCents + q.deliveryFeeCents + q.taxCents + q.tipCents);
      expect(q.taxCents).toBe(q.foodTaxCents + q.serviceFeeTaxCents + q.deliveryTaxCents);
      expect(q.taxBreakdown.reduce((s, t) => s + t.taxCents, 0n)).toBe(q.taxCents);
      expect(q.lines.reduce((s, l) => s + l.subtotalCents, 0n)).toBe(q.subtotalCents);
      expect(q.applicationFeeCents).toBeLessThanOrEqual(q.totalCents);
      expect(priceCart(input)).toEqual(q); // deterministic
    });
    expect(priced).toBeGreaterThan(RUNS / 2); // the property must exercise real quotes, not only refusals
  });
});
