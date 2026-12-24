import { describe, expect, it } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { outcomeOf } from "./actionOutcome.ts";
import { acceptCountdown, arrivals, byLane, decidedOn, defaultPrep, laneOf, sameToStaff, upsertLive, URGENT_MS, reminderDue } from "./boardModel.ts";
import { changesVerdict, removalList, stepRemoval } from "./changesModel.ts";
import { lateOutcome, queueableKind, stillKept } from "./pendingModel.ts";
import { KEYPAD_START, keypadReducer, lockExpired, type KeypadState } from "./pickupKeypad.ts";
import { laterEventId } from "./useStoreEvents.ts";
import { ITEM_A, ITEM_B, ORDER_ID, testOrder } from "./testOrder.ts";

const DEADLINE = "2026-12-21T18:27:00.000Z";
const at = (iso: string) => Date.parse(iso);

describe("a version that moved on its own", () => {
  it("goes ahead when only the charge or the till changed, never when something staff saw did", () => {
    const seen = testOrder({ status: "ACCEPTED" });
    expect(sameToStaff(seen, { ...seen, version: 9, payment_status: "CAPTURED" })).toBe(true);
    expect(sameToStaff(seen, { ...seen, version: 9, status: "PREPARING" })).toBe(false);
    expect(sameToStaff(seen, { ...seen, version: 9, cancel_requested: true })).toBe(false);
    expect(sameToStaff(seen, { ...seen, version: 9, delivery: { by: "OWN_DRIVER", step: "ASSIGNED", driver_id: ORDER_ID, person: "Sam", eta: null, can_assign: true, problems: [] } })).toBe(false);
  });
});

describe("a tap kept offline", () => {
  it("still fits after the charge went through, not after a colleague moved the order, and keeps nothing about the customer", () => {
    const seen = testOrder({ status: "ACCEPTED" });
    expect(decidedOn({ ...seen, version: 9, payment_status: "CAPTURED" })).toBe(decidedOn(seen));
    expect(decidedOn({ ...seen, prep_adjustments: 1 })).not.toBe(decidedOn(seen));
    expect(decidedOn({ ...seen, status: "PREPARING" })).not.toBe(decidedOn(seen));
    expect(decidedOn({ ...seen, customer_label: "Zebra Q." })).not.toContain("Zebra");
  });
});

describe("lanes (08 §4.2)", () => {
  it("puts PLACED in New, ACCEPTED/PREPARING in the kitchen, READY/OUT_FOR_DELIVERY in Ready, and drops ended orders", () => {
    expect(laneOf({ status: "PLACED" })).toBe("new");
    expect(laneOf({ status: "ACCEPTED" })).toBe("kitchen");
    expect(laneOf({ status: "PREPARING" })).toBe("kitchen");
    expect(laneOf({ status: "READY" })).toBe("ready");
    expect(laneOf({ status: "OUT_FOR_DELIVERY" })).toBe("ready");
    for (const s of ["COMPLETED", "REJECTED", "EXPIRED", "CANCELED", "DELIVERED", "DELIVERY_FAILED"] as const) expect(laneOf({ status: s })).toBeNull();
    const lanes = byLane([testOrder(), testOrder({ order_id: "b", status: "PREPARING" }), testOrder({ order_id: "c", status: "COMPLETED" })]);
    expect([lanes.new.length, lanes.kitchen.length, lanes.ready.length]).toEqual([1, 1, 0]);
  });
});

describe("ORDER_CHANGED handling (08 §10)", () => {
  it("409 ORDER_CHANGED with the current order replaces the card with the server's copy", () => {
    const mine = testOrder({ version: 3, status: "PLACED" });
    const current = testOrder({ version: 4, status: "ACCEPTED", promised_ready_at: "2026-12-21T18:45:00.000Z" });
    const outcome = outcomeOf(new ApiFailure(409, "ORDER_CHANGED", "This order changed on another screen", { order: current }));
    expect(outcome.kind).toBe("changed");
    expect(outcomeOf(new ApiFailure(409, "INVALID_TRANSITION", "Orders are stopped here", { reason: "SAFETY_STOP" })).kind).toBe("stopped"); // EC-243
    if (outcome.kind !== "changed") return;
    const board = upsertLive([mine], outcome.order);
    expect(board).toHaveLength(1);
    expect(board[0]).toMatchObject({ order_id: ORDER_ID, version: 4, status: "ACCEPTED" });
    expect(laneOf(board[0] ?? mine)).toBe("kitchen");
  });

  it("a changed order that has left the board (rejected elsewhere) is removed", () => {
    const outcome = outcomeOf(new ApiFailure(409, "ORDER_CHANGED", "changed", { order: testOrder({ version: 5, status: "REJECTED" }) }));
    if (outcome.kind !== "changed") throw new Error("expected changed");
    expect(upsertLive([testOrder()], outcome.order)).toEqual([]);
  });

  it("never lets an older copy overwrite a newer one (SSE refetch and action replies can cross)", () => {
    const newer = testOrder({ version: 6, status: "READY" });
    expect(upsertLive([newer], testOrder({ version: 5, status: "PREPARING" }))).toEqual([newer]);
  });

  it("a malformed ORDER_CHANGED payload is not trusted; other codes map to calm outcomes", () => {
    expect(outcomeOf(new ApiFailure(409, "ORDER_CHANGED", "x", { order: { order_id: "nope" } })).kind).toBe("invalid");
    expect(outcomeOf(new ApiFailure(422, "CHANGES_TOO_LARGE", "x")).kind).toBe("tooLarge");
    expect(outcomeOf(new ApiFailure(403, "ROLE_NOT_ALLOWED", "x")).kind).toBe("role");
    expect(outcomeOf(new ApiFailure(401, "STEP_UP_REQUIRED", "x")).kind).toBe("stepUp");
    expect(outcomeOf(new ApiFailure(404, "NOT_FOUND", "x")).kind).toBe("gone");
    expect(outcomeOf(new ApiFailure(0, "OFFLINE", "x")).kind).toBe("offline");
    expect(outcomeOf(new Error("boom")).kind).toBe("failed");
  });
});

describe("accept countdown urgency", () => {
  it("is calm above 60 s, urgent inside the last 60 s, expired at the deadline", () => {
    expect(acceptCountdown(DEADLINE, at(DEADLINE) - URGENT_MS - 1000)).toMatchObject({ urgent: false, expired: false, leftMs: 61_000 });
    expect(acceptCountdown(DEADLINE, at(DEADLINE) - URGENT_MS)).toMatchObject({ urgent: false });
    expect(acceptCountdown(DEADLINE, at(DEADLINE) - 59_999)).toMatchObject({ urgent: true, expired: false });
    expect(acceptCountdown(DEADLINE, at(DEADLINE) + 5000)).toEqual({ leftMs: 0, urgent: true, expired: true });
  });
});

describe("new-order arrivals and prep defaults", () => {
  it("reports only PLACED orders not seen before", () => {
    const seen = new Set(["a"]);
    expect(arrivals(seen, [testOrder({ order_id: "a" }), testOrder({ order_id: "b" }), testOrder({ order_id: "c", status: "READY" })])).toEqual(["b"]);
  });
  it("pre-selects the first prep chip at or above store default + busy extra", () => {
    expect(defaultPrep(15, 0)).toBe(15);
    expect(defaultPrep(12, 0)).toBe(15);
    expect(defaultPrep(15, 20)).toBe(45);
    expect(defaultPrep(40, 30)).toBe(45);
  });
  it("compares SSE event ids as integers", () => {
    expect(laterEventId("9", "10")).toBe("10");
    expect(laterEventId("10", "9")).toBe("10");
    expect(laterEventId("10", "bogus")).toBe("10");
  });
});

describe("accept with changes model (MRC-006/007)", () => {
  const order = testOrder();
  const [a, b] = order.items;
  it("steps removals within 0..quantity and lists them in item order", () => {
    if (!a || !b) throw new Error("fixture");
    let r = stepRemoval({}, b, 1);
    r = stepRemoval(r, a, 1);
    r = stepRemoval(r, a, 1);
    r = stepRemoval(r, a, 1); // capped at quantity 2
    expect(removalList(order, r)).toEqual([{ order_item_id: ITEM_A, quantity: 2 }, { order_item_id: ITEM_B, quantity: 1 }]);
    r = stepRemoval(stepRemoval(r, b, -1), b, -1); // never below zero, and zero drops the line
    expect(removalList(order, r)).toEqual([{ order_item_id: ITEM_A, quantity: 2 }]);
  });
  it("only lets staff confirm on a fresh, allowed server preview", () => {
    expect(changesVerdict({ kind: "none" })).toBe("pick");
    expect(changesVerdict({ kind: "loading" })).toBe("wait");
    expect(changesVerdict({ kind: "error" })).toBe("error");
    expect(changesVerdict({ kind: "ready", preview: { new_total_cents: 1700, reduction_cents: 640, allowed: true } })).toBe("ok");
    expect(changesVerdict({ kind: "ready", preview: { new_total_cents: 0, reduction_cents: 0, allowed: false } })).toBe("tooLarge");
  });
});

describe("pickup keypad states (MRC-011)", () => {
  const typed = (code: string): KeypadState => [...code].reduce((s, d) => keypadReducer(s, { type: "digit", digit: d }), KEYPAD_START);
  it("takes four digits only and submits only when complete", () => {
    expect(typed("12345").digits).toBe("1234");
    expect(keypadReducer(typed("12"), { type: "submit" }).phase).toBe("entry");
    expect(keypadReducer(typed("1234"), { type: "submit" }).phase).toBe("checking");
    expect(keypadReducer(typed("1a"), { type: "back" }).digits).toBe("");
  });
  it("a wrong code clears the digits and shows tries left; typing again starts over", () => {
    const wrong = keypadReducer(keypadReducer(typed("1234"), { type: "submit" }), { type: "result", result: { result: "WRONG_CODE", attempts_left: 2 } });
    expect(wrong).toEqual({ digits: "", phase: "wrong", attemptsLeft: 2, lockedUntil: null });
    expect(keypadReducer(wrong, { type: "digit", digit: "5" })).toMatchObject({ digits: "5", phase: "entry" });
  });
  it("locks: no typing until the lock time passes, then Try again resets", () => {
    const locked = keypadReducer({ ...typed("1234"), phase: "checking" }, { type: "result", result: { result: "LOCKED", locked_until: "2026-12-21T18:40:00.000Z" } });
    expect(locked.phase).toBe("locked");
    expect(keypadReducer(locked, { type: "digit", digit: "1" })).toBe(locked);
    expect(lockExpired(locked, at("2026-12-21T18:39:59.000Z"))).toBe(false);
    expect(lockExpired(locked, at("2026-12-21T18:40:00.000Z"))).toBe(true);
    expect(keypadReducer(locked, { type: "unlock" })).toEqual(KEYPAD_START);
  });
  it("a network failure keeps the digits so staff can check again; VERIFIED ends entry", () => {
    const checking = keypadReducer(typed("1234"), { type: "submit" });
    expect(keypadReducer(checking, { type: "failed" })).toMatchObject({ digits: "1234", phase: "entry" });
    const done = keypadReducer(checking, { type: "result", result: { result: "VERIFIED" } });
    expect(done.phase).toBe("verified");
    expect(keypadReducer(done, { type: "digit", digit: "1" })).toBe(done);
  });
});

describe("an order nobody accepts (MRC-003)", () => {
  const at = Date.parse("2027-01-15T17:00:00Z");
  const order = { status: "PLACED" as const, placed_at: new Date(at).toISOString(), accept_deadline_at: new Date(at + 180_000).toISOString() };
  it("rings again after a minute, every 15 s, until someone acts or time runs out", () => {
    expect(reminderDue([order], at + 59_000, at)).toBe(false);
    expect(reminderDue([order], at + 60_000, at)).toBe(true);
    expect(reminderDue([order], at + 70_000, at + 60_000)).toBe(false);
    expect(reminderDue([order], at + 75_000, at + 60_000)).toBe(true);
    expect(reminderDue([{ ...order, status: "ACCEPTED" }], at + 90_000, at)).toBe(false);
    expect(reminderDue([order], at + 180_000, at)).toBe(false);
  });
});

describe("taps made offline (MRC-012)", () => {
  it("queues kitchen steps, never steps that need an answer now", () => {
    expect(queueableKind("ready")).toBe("ready");
    expect(queueableKind("accept")).toBe("accept");
    for (const kind of ["handover-override", "cancel-request", "assign-driver", "delivery-result"] as const) expect(queueableKind(kind)).toBeNull();
  });
  it("says when the order expired first, and tries again only when nothing was decided", () => {
    expect(lateOutcome({ kind: "changed", acceptedBy: null, order: testOrder({ status: "EXPIRED" }) })).toBe("expired");
    expect(lateOutcome({ kind: "changed", acceptedBy: null, order: testOrder({ status: "READY" }) })).toBe("moved");
    expect(lateOutcome({ kind: "gone" })).toBe("moved");
    expect(lateOutcome({ kind: "offline" })).toBe("again");
    expect(lateOutcome({ kind: "failed" })).toBe("again");
  });
  it("is forgotten after 24 hours", () => {
    const p = { orderId: ORDER_ID, storeId: "s", code: "K7P-2QX", version: 1, seen: "", by: "me", action: { kind: "ready" } as const, key: "k", at: 0 };
    expect(stillKept(p, 86_399_999, "me")).toBe(true);
    expect(stillKept(p, 86_400_000, "me")).toBe(false);
    expect(stillKept(p, 0, "a colleague")).toBe(false); // a shared tablet: nobody sends another person's tap
  });
});
