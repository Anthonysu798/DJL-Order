// Staff role bodies and the audit log's time window (specs/09 §1, §12).
import { describe, expect, it } from "vitest";
import { AuditQuery, auditWindow } from "./audit.ts";
import { StaffGrantBody, StaffRevokeBody, StaffRoleBody } from "./staff.ts";

const REASON = "Checked on a video call";

describe("staff role bodies", () => {
  it("take one of four roles, a real address and a reason of 10 to 500 characters", () => {
    for (const role of ["SUPPORT", "OPS", "FINANCE", "ADMIN"]) expect(StaffGrantBody.safeParse({ email: "a@example.test", role, reason: REASON }).success, role).toBe(true);
    for (const bad of [{ role: "OWNER" }, { role: "admin" }, { email: "nobody" }, { email: `${"a".repeat(250)}@example.test` }, { reason: "too short" }, { reason: "x".repeat(501) }, { reason: "   padded   " }]) {
      expect(StaffGrantBody.safeParse({ email: "a@example.test", role: "OPS", reason: REASON, ...bad }).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
    expect(StaffRoleBody.safeParse({ role: "OPS", reason: REASON }).success).toBe(true);
    expect(StaffRevokeBody.safeParse({ reason: REASON }).success).toBe(true);
  });
  it("refuse keys they don't know (nobody sets their own second step or grantor)", () => {
    expect(StaffGrantBody.safeParse({ email: "a@example.test", role: "OPS", reason: REASON, mfa_enrolled_at: "2026-01-01T00:00:00Z" }).success).toBe(false);
    expect(StaffRoleBody.safeParse({ role: "OPS", reason: REASON, user_id: "x" }).success).toBe(false);
    expect(StaffRevokeBody.safeParse({ reason: REASON, keep_sessions: true }).success).toBe(false);
  });
});

describe("the audit log's window", () => {
  it("a day runs from its first instant to its last, in UTC; an instant includes itself", () => {
    expect(auditWindow({})).toEqual({ from: null, before: null });
    expect(auditWindow({ from: "2026-12-24", to: "2026-12-24" })).toEqual({ from: new Date("2026-12-24T00:00:00Z"), before: new Date("2026-12-25T00:00:00Z") });
    expect(auditWindow({ from: "2026-12-24T09:00:00-05:00", to: "2026-12-24T14:00:00.000Z" })).toEqual({ from: new Date("2026-12-24T14:00:00Z"), before: new Date("2026-12-24T14:00:00.001Z") });
  });
  it.each([
    [{ from: "2026-12-01", to: "2026-12-24" }, true], [{ from: "2026-12-24", to: "2026-12-24" }, true], [{ to: "2026-12-24" }, true], [{ from: "2026-12-24T00:00:00Z" }, true],
    [{ from: "2026-12-24T10:00:00Z", to: "2026-12-24" }, true], [{ from: "2026-12-24T10:00:00Z", to: "2026-12-24T10:00:00Z" }, true],
    [{ from: "2026-12-25", to: "2026-12-24" }, false], [{ from: "2026-12-24T10:00:00Z", to: "2026-12-24T09:59:59Z" }, false], [{ from: "2026-12-24T19:30:00-05:00", to: "2026-12-24" }, false],
    [{ from: "2026-02-30" }, false], [{ from: "24/12/2026" }, false], [{ to: "2026-12-24T10:00:00" }, false], [{ from: "" }, false], [{ from: "now" }, false], [{ since: "2026-12-24" }, false],
  ])("%j is accepted: %s", (query, ok) => { expect(AuditQuery.safeParse(query).success).toBe(ok); });
  it("keeps the other filters as they were", () => {
    expect(AuditQuery.parse({ action: "staff.", actor: "admin@test.maple", before: "120", from: "2026-12-01" })).toEqual({ action: "staff.", actor: "admin@test.maple", before: "120", from: "2026-12-01" });
  });
});
