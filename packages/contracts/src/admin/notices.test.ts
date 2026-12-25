// 09 §17: the wire shape of the bell's inbox is closed, so nothing about a customer can ride along with a notice.
import { describe, expect, it } from "vitest";
import { StaffNotice, StaffNoticePage, StaffNoticeQuery, StaffNoticeRead, StaffNoticesMarked } from "./notices.ts";

const ID = "01940000-0000-7000-8000-000000000001";
const row = {
  id: ID, kind: "EXCEPTION_OPENED", created_at: "2026-12-21T15:00:00.000Z", read: false, target_id: ID, target_key: null,
  order_id: ID, short_code: "A1B2", store_name: "Chatime", exception_type: "LATE_ORDER", case_category: null, urgent: false,
};

describe("09 §17 staff notice contracts", () => {
  it("accepts a page with a notice about a thing and one about a switch", () => {
    const page = StaffNoticePage.parse({
      notices: [row, { ...row, kind: "SWITCH_OFF", target_id: null, target_key: "orders.new", order_id: null, short_code: null, store_name: null, exception_type: null, read: true }],
      unread: 1, next: `1798000000000.${ID}`,
    });
    expect(page.notices).toHaveLength(2);
    expect(StaffNoticesMarked.parse({ marked: 2, unread: 0 })).toEqual({ marked: 2, unread: 0 });
  });

  it("rejects unknown keys, kinds we never write, a name that is too long and a made-up cursor", () => {
    for (const bad of [{ ...row, customer_name: "Ada" }, { ...row, note: "call me" }, { ...row, kind: "ORDER_PLACED" }, { ...row, store_name: "x".repeat(121) }, { ...row, target_key: "k".repeat(61) }, { ...row, exception_type: "SOMETHING" }]) {
      expect(StaffNotice.safeParse(bad).success, JSON.stringify(bad).slice(0, 80)).toBe(false);
    }
    expect(StaffNoticePage.safeParse({ notices: [], unread: 101, next: null }).success).toBe(false);
    expect(StaffNoticePage.safeParse({ notices: [], unread: 0, next: "2026-12-21" }).success).toBe(false);
  });

  it("the list asks for all or unread, and for the page after a cursor", () => {
    expect(StaffNoticeQuery.parse({})).toEqual({ view: "ALL" });
    expect(StaffNoticeQuery.parse({ view: "UNREAD", before: `1798000000000.${ID}` }).view).toBe("UNREAD");
    for (const bad of [{ view: "MINE" }, { before: "1" }, { before: `x.${ID}` }, { role: "ADMIN" }, { user_id: ID }]) expect(StaffNoticeQuery.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it("marking read names some notices, or everything up to an instant, never both and never somebody else", () => {
    expect(StaffNoticeRead.safeParse({ ids: [ID] }).success).toBe(true);
    expect(StaffNoticeRead.safeParse({ all: true, until: "2026-12-21T15:00:00.000Z" }).success).toBe(true);
    const many = Array.from({ length: 101 }, () => ID);
    for (const bad of [{}, { ids: [] }, { ids: many }, { ids: ["nope"] }, { all: true }, { all: false, until: "2026-12-21T15:00:00.000Z" }, { ids: [ID], all: true, until: "2026-12-21T15:00:00.000Z" }, { ids: [ID], user_id: ID }]) {
      expect(StaffNoticeRead.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
    }
  });
});
