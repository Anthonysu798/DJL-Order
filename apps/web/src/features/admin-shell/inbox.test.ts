// 09 §17: the bell's list on the page. Where a notice leads, what it says, and how a fresh read, an older page and a
// mark made a moment ago come together without losing a notice or bringing a dot back.
import type { StaffNotice } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import { describe, expect, it } from "vitest";
import { EMPTY, hrefOf, inboxPath, pageOf, withFresh, withOlder, withRead, type Inbox } from "./inbox.ts";
import { wordsOf } from "./noticeWords.ts";

const id = (n: number) => `01940000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const at = (n: number) => new Date(Date.UTC(2026, 11, 21, 15, 0, n)).toISOString();
/** Notice `n` was made at second `n`: a higher number is newer. */
const notice = (n: number, over: Partial<StaffNotice> = {}): StaffNotice => ({
  id: id(n), kind: "EXCEPTION_OPENED", created_at: at(n), read: false, target_id: id(900 + n), target_key: null, order_id: null, short_code: null, store_name: null,
  exception_type: null, case_category: null, urgent: false, ...over,
});
const box = (ns: readonly number[], next: string | null = null, unread = ns.length): Inbox => ({ notices: ns.map((n) => notice(n)), unread, next });
const idsOf = (b: Inbox) => b.notices.map((n) => Number(n.id.slice(-4)));
const none: ReadonlySet<string> = new Set();
const t = (key: MessageKey) => key as string;

describe("09 §17 an answer that is not a page of notices", () => {
  it("is a failed read, never a list: the bell sits in the frame of every page", () => {
    for (const bad of [null, undefined, "<html>Back soon</html>", {}, { notices: null, unread: 0 }, { notices: [] }]) expect(() => pageOf(bad)).toThrow();
    expect(pageOf({ notices: [], unread: 0, next: null })).toEqual(EMPTY);
  });
});

describe("09 §17 where a notice leads", () => {
  it("each kind opens the page of its thing", () => {
    expect(hrefOf(notice(1, { order_id: id(7) }))).toBe(`/admin/orders/${id(7)}`);
    expect(hrefOf(notice(1))).toBe("/admin/exceptions"); // a problem without an order
    expect(hrefOf(notice(1, { kind: "CASE_OPENED" }))).toBe(`/admin/support/${id(901)}`);
    expect(hrefOf(notice(1, { kind: "CASE_REPLIED" }))).toBe(`/admin/support/${id(901)}`);
    expect(hrefOf(notice(1, { kind: "STORE_SUBMITTED" }))).toBe(`/admin/stores/${id(901)}`);
    expect(hrefOf(notice(1, { kind: "SWITCH_OFF", target_id: null, target_key: "orders.new" }))).toBe("/admin/switches");
    expect(hrefOf(notice(1, { kind: "FEE_PROPOSED" }))).toBe("/admin/fees");
    for (const kind of ["STAFF_GRANTED", "STAFF_ROLE_CHANGED", "STAFF_REVOKED", "ROLE_YOURS"] as const) expect(hrefOf(notice(1, { kind, target_key: "OPS" }))).toBe("/admin/access");
  });

  it("the list asks for a view and, for an older page, the cursor it was given", () => {
    expect(inboxPath("ALL")).toBe("/v1/admin/notices?view=ALL");
    expect(inboxPath("UNREAD", `1798000000000.${id(1)}`)).toBe(`/v1/admin/notices?view=UNREAD&before=1798000000000.${id(1)}`);
  });
});

describe("09 §17 what a notice says", () => {
  it("a problem is named by its type, a case by its category, a store by its name", () => {
    expect(wordsOf(notice(1, { exception_type: "LATE_ORDER", store_name: "Chatime", short_code: "A1B2" }), t)).toEqual({ title: "admin.exceptions.type.LATE_ORDER", about: ["Chatime"], code: "A1B2" });
    expect(wordsOf(notice(1), t)).toEqual({ title: "inbox.kind.EXCEPTION_OPENED", about: [], code: null }); // the problem is gone
    expect(wordsOf(notice(1, { kind: "CASE_REPLIED", case_category: "ALLERGY", store_name: "Chatime", short_code: "A1B2" }), t))
      .toEqual({ title: "tools.support.category.ALLERGY", about: ["inbox.kind.CASE_REPLIED", "Chatime"], code: "A1B2" });
    expect(wordsOf(notice(1, { kind: "STORE_SUBMITTED", store_name: "Chatime" }), t)).toEqual({ title: "Chatime", about: ["inbox.kind.STORE_SUBMITTED"], code: null });
    expect(wordsOf(notice(1, { kind: "STORE_SUBMITTED" }), t).title).toBe("inbox.store");
    expect(wordsOf(notice(1, { kind: "FEE_PROPOSED", store_name: "Chatime" }), t)).toEqual({ title: "inbox.kind.FEE_PROPOSED", about: ["inbox.decide", "Chatime"], code: null });
  });

  it("a switch is shown by its name, or by its key when this build has no name for it; a role by its name", () => {
    const named = (key: MessageKey) => (key === "admin.switches.key.orders_new" ? "New orders" : key);
    expect(wordsOf(notice(1, { kind: "SWITCH_OFF", target_id: null, target_key: "orders.new" }), named)).toEqual({ title: "inbox.kind.SWITCH_OFF", about: ["New orders"], code: null });
    expect(wordsOf(notice(1, { kind: "SWITCH_ON", target_id: null, target_key: "new.thing" }), named).about).toEqual(["new.thing"]);
    expect(wordsOf(notice(1, { kind: "STAFF_GRANTED", target_key: "OPS" }), t)).toEqual({ title: "inbox.kind.STAFF_GRANTED", about: ["admin.role.OPS"], code: null });
    expect(wordsOf(notice(1, { kind: "ROLE_YOURS", target_id: null, target_key: "FINANCE" }), t).about).toEqual(["admin.role.FINANCE"]);
    expect(wordsOf(notice(1, { kind: "STAFF_REVOKED", target_key: "OWNER" }), t).about).toEqual([]); // not a role of ours: say nothing
  });
});

describe("09 §17 keeping the list current", () => {
  it("a fresh read replaces a list that fits in one page", () => {
    expect(withFresh(EMPTY, box([3, 2, 1]), none)).toEqual(box([3, 2, 1]));
    expect(idsOf(withFresh(box([2, 1]), box([3, 2, 1]), none))).toEqual([3, 2, 1]);
  });

  it("older pages already on screen stay under a fresh first page that joins up with them", () => {
    const shown = box([5, 4, 3, 2, 1], "cursor-after-1");
    const merged = withFresh(shown, box([6, 5, 4], "cursor-after-4", 9), none);
    expect(idsOf(merged)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(merged).toMatchObject({ unread: 9, next: "cursor-after-1" });
  });

  it("when more than a page arrived in between, the list starts again instead of hiding a hole", () => {
    const merged = withFresh(box([3, 2, 1], "cursor-after-1"), box([9, 8, 7], "cursor-after-7"), none);
    expect(idsOf(merged)).toEqual([9, 8, 7]);
    expect(merged.next).toBe("cursor-after-7");
  });

  it("an answer that was on its way does not bring back the dot of a notice marked a moment ago", () => {
    const merged = withFresh(box([2, 1]), box([2, 1]), new Set([id(2)]));
    expect(merged.notices.map((n) => n.read)).toEqual([true, false]);
  });

  it("an older page goes under the list once, and only for the cursor the list still has", () => {
    const shown = box([4, 3], "c3");
    const more = withOlder(shown, "c3", box([3, 2, 1], null), new Set([id(1)]));
    expect(idsOf(more)).toEqual([4, 3, 2, 1]);
    expect(more.next).toBeNull();
    expect(more.notices.at(-1)?.read).toBe(true);
    expect(withOlder(shown, "an-old-cursor", box([2, 1]), none)).toBe(shown);
  });

  it("marking read takes the dots away at once and lowers the count, never below zero", () => {
    const shown = box([3, 2, 1], "c", 5);
    const one = withRead(shown, [id(2), id(2), id(77)]);
    expect(one.notices.map((n) => n.read)).toEqual([false, true, false]);
    expect(one).toMatchObject({ unread: 4, next: "c" });
    expect(withRead(one, [id(2)]).unread).toBe(4); // already read: nothing changes
    const all = withRead(shown, null);
    expect(all.notices.every((n) => n.read)).toBe(true);
    expect(all.unread).toBe(0);
    expect(withRead(box([1], null, 0), [id(1)]).unread).toBe(0);
  });
});
