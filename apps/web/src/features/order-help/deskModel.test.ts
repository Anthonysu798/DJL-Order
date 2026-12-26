import { describe, expect, it } from "vitest";
import { conversation, replyTarget, staffReplies, turnCount } from "./deskModel.ts";
import type { SentReport } from "./useReport.ts";
import type { SupportCase } from "./useSupportThread.ts";

const one = (id: string, at: string, over: Partial<SupportCase> = {}): SupportCase => ({ id, category: "LATE", status: "OPEN", opened_at: at, description: "x", may_reply: true, messages: [], ...over });
const sent = (caseId: string): SentReport => ({
  result: { case_id: caseId, reference: "ABCD1234", priority: "URGENT" }, left: { caseId, waiting: [], unreadable: 0 },
  category: "ALLERGY_REACTION", description: "Hives", photos: [], at: "2026-12-24T18:00:00.000Z",
});

describe("the help conversation", () => {
  it("reads oldest first, whatever order the thread came in", () => {
    const cases = [one("b", "2026-12-24T12:00:00.000Z"), one("a", "2026-12-23T12:00:00.000Z")];
    expect(conversation(cases, null).map((c) => c.id)).toEqual(["a", "b"]);
  });
  it("shows a report that was just sent until the thread has it, and then only once", () => {
    const before = conversation([one("a", "2026-12-23T12:00:00.000Z")], sent("new"));
    expect(before.map((c) => c.id)).toEqual(["a", "new"]);
    expect(before[1]).toMatchObject({ category: "ALLERGY", description: "Hives", may_reply: false, status: "OPEN", messages: [] });
    expect(conversation([one("new", "2026-12-24T18:00:01.000Z")], sent("new"))).toHaveLength(1);
  });
  it("answers the newest report that can be answered, or the one that was picked", () => {
    const cases = [one("a", "1"), one("b", "2"), one("c", "3", { may_reply: false })];
    expect(replyTarget(cases, null)?.id).toBe("b");
    expect(replyTarget(cases, "a")?.id).toBe("a");
    expect(replyTarget(cases, "c")?.id).toBe("b");
    expect(replyTarget([one("c", "3", { may_reply: false })], null)).toBeNull();
  });
  it("counts what was said", () => {
    const said = [{ id: "1", from_us: true, body: "Hi", sent_at: "1" }, { id: "2", from_us: false, body: "Hello", sent_at: "2" }];
    const cases = [one("a", "1", { messages: said }), one("b", "2")];
    expect(staffReplies(cases)).toBe(1);
    expect(turnCount(cases)).toBe(4);
  });
});
