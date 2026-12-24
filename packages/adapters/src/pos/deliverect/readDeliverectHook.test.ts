// Deliverect's messages: who may send one, how old it may be, and what it means (02 §10.5, EC-103).
import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SYNTHETIC_DELIVERECT_LINK_ID as LINK, syntheticDeliverectMenu } from "./fixtures/menuFixture.ts";
import { DELIVERECT_SIGNATURE_HEADER, readDeliverectHook, ticketStep } from "./readDeliverectHook.ts";
import type { DeliverectHook } from "../types.ts";

const NOW = new Date("2027-01-15T17:00:00Z");
const SECRET = randomBytes(32).toString("hex");
const clock = { now: () => NOW };
const bytes = (v: unknown) => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const sign = (raw: Uint8Array, secret: string) => new Headers({ [DELIVERECT_SIGNATURE_HEADER]: createHmac("sha256", secret).update(raw).digest("hex") });
const live = (hook: DeliverectHook, body: unknown, key = SECRET) => { const raw = bytes(body); return readDeliverectHook(hook, raw, sign(raw, key), { secret: SECRET, clock }); };
const failure = (fn: () => unknown): string => { try { fn(); return "none"; } catch (e) { return (e as { kind: string }).kind; } };
const status = (o: Record<string, unknown> = {}) => ({ orderId: "61bb00000000000000000001", status: 20, timeStamp: "2027-01-15T16:59:30Z", receiptId: "", reason: "", channelOrderId: "o-1", location: "5caa000000000000000000b8", channelLink: LINK, ...o });

describe("the signature", () => {
  it("production: only our secret, on the exact bytes; the staging way is not accepted", () => {
    expect(live("STATUS", status())).toMatchObject({ kind: "STATUS", linkId: LINK, orderId: "o-1", step: "CONFIRMED" });
    expect(failure(() => live("STATUS", status(), LINK))).toBe("BAD_SIGNATURE");
    expect(failure(() => readDeliverectHook("STATUS", bytes(`${JSON.stringify(status())} `), sign(bytes(status()), SECRET), { secret: SECRET, clock }))).toBe("BAD_SIGNATURE");
    expect(failure(() => readDeliverectHook("STATUS", bytes(status()), new Headers(), { secret: SECRET, clock }))).toBe("BAD_SIGNATURE");
    const header = `${createHmac("sha256", SECRET).update(bytes(status())).digest("hex")}zz`;
    expect(failure(() => readDeliverectHook("STATUS", bytes(status()), new Headers({ [DELIVERECT_SIGNATURE_HEADER]: header }), { secret: SECRET, clock }))).toBe("BAD_SIGNATURE");
  });

  it("staging: signed with the link's id from the message, also when the message is a list of menus", () => {
    const staging = (hook: DeliverectHook, body: unknown, key: string) => { const raw = bytes(body); return readDeliverectHook(hook, raw, sign(raw, key), { secret: null, clock }); };
    expect(staging("STATUS", status(), LINK)).toMatchObject({ kind: "STATUS" });
    expect(staging("MENU", syntheticDeliverectMenu(), LINK)).toMatchObject({ kind: "MENU", linkId: LINK });
    expect(failure(() => staging("STATUS", status(), "another"))).toBe("BAD_SIGNATURE");
    expect(failure(() => staging("STATUS", { status: 20 }, ""))).toBe("BAD_SIGNATURE");
  });

  it("a status older than 5 minutes is refused; without a time it is read", () => {
    expect(failure(() => live("STATUS", status({ timeStamp: "2027-01-15T16:54:59Z" })))).toBe("BAD_SIGNATURE");
    expect(failure(() => live("STATUS", status({ timeStamp: "soon" })))).toBe("BAD_SIGNATURE");
    expect(live("STATUS", status({ timeStamp: undefined }))).toMatchObject({ step: "CONFIRMED" });
  });
});

describe("what the numbers mean", () => {
  it("received is not accepted, and accepted by a silent till is not ready", () => {
    const table = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 10, 20, 25, 30, 35, 40, 45, 50, 60, 70, 81, 90, 95, 110, 115, 120, 121, 122, 123, 124, 125, 126, 129, 999].map((n) => [n, ticketStep(n)]));
    const having = (step: string) => Object.entries(table).filter(([, s]) => s === step).map(([n]) => Number(n));
    expect(having("RECEIVED")).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 10, 30, 45, 81, 115, 123, 129, 999]);
    expect(having("HELD")).toEqual([25]);
    expect(having("CONFIRMED")).toEqual([20, 40, 50, 95]);
    expect(having("READY")).toEqual([60, 70, 90]);
    expect(having("CANCELED")).toEqual([35, 110]);
    expect(having("FAILED")).toEqual([120, 121, 122, 124, 125]);
    expect(having("CANCEL_REFUSED")).toEqual([126]);
  });
});

describe("the other messages", () => {
  it("registering, busy and sold out, with the full list wherever they put it", () => {
    expect(live("REGISTER", { status: "register", channelLocationId: "DJL-AAAA", channelLinkId: LINK, locationId: "5caa000000000000000000b8", channelLinkName: "x" })).toEqual({ kind: "REGISTER", status: "register", linkId: LINK, locationId: "5caa000000000000000000b8", code: "DJL-AAAA" });
    expect(live("BUSY", { accountId: "a", locationId: "b", channelLinkId: LINK, status: "BUSY", delay: 30 })).toEqual({ kind: "BUSY", linkId: LINK, status: "BUSY", delayMinutes: 30 });
    const pie = { plu: "PIE1", snoozeStart: "2027-01-15T17:00:00Z", snoozeEnd: "2027-01-15T22:00:00Z" };
    const op = (action: string, inside: boolean, all: unknown[]) => ({ accountId: "a", locationId: "b", channelLinkId: LINK, operations: [{ action, data: { items: [pie], ...(inside ? { allSnoozedItems: all } : {}) }, ...(inside ? {} : { allSnoozedItems: all }) }] });
    for (const inside of [true, false]) {
      expect(live("SNOOZE", op("snooze", inside, [pie]))).toEqual({ kind: "SNOOZE", linkId: LINK, changes: [{ externalId: "PIE1", until: "2027-01-15T22:00:00.000Z", off: true }], all: [{ externalId: "PIE1", until: "2027-01-15T22:00:00.000Z" }] });
      expect(live("SNOOZE", op("unsnooze", inside, []))).toMatchObject({ changes: [{ externalId: "PIE1", off: false }], all: [] });
    }
  });

  it("another shape, no JSON, two restaurants in one menu, too many menus: refused; the reason holds no value from it", () => {
    expect(failure(() => live("BUSY", { channelLinkId: LINK, status: "CLOSED" }))).toBe("REJECTED");
    expect(failure(() => live("MENU", "{not json"))).toBe("REJECTED");
    expect(failure(() => live("MENU", [...syntheticDeliverectMenu(), ...syntheticDeliverectMenu("61aa00000000000000000fff")]))).toBe("REJECTED");
    expect(failure(() => live("MENU", Array.from({ length: 21 }, () => syntheticDeliverectMenu()[0])))).toBe("REJECTED");
    try { live("BUSY", { channelLinkId: LINK, status: "SECRET-WORDS" }); } catch (e) { expect((e as Error).message).not.toContain("SECRET"); }
  });
});
