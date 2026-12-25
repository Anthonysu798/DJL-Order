// RT-037 (specs/14 §4): invisible format characters in a staff reason. The reason an ADMIN types is kept on the audit
// log, shown back to other staff and written into the CSV export, so StaffNote refuses control characters, zero-width
// spaces and direction overrides (RT-036). An earlier list left gaps: Unicode tag characters (U+E0000–E007F) can spell
// a hidden ASCII message into the log, and some bidirectional and format characters (the Arabic letter mark U+061C, soft
// hyphen U+00AD, U+180E, the zero-width joiner U+200D) slipped through, so hidden text reached the audit log and CSV.
// This attacks the real console over HTTP: a grant whose reason carries such characters must be refused (400), nothing
// must be written, and ordinary reasons with line breaks and tabs must still pass.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codeOf, openConsole, REASON, type Console, type Session } from "./console.fixture.ts";

let w: Console;
let admin: Session;

// Tag characters that encode the ASCII of "SUPERADMIN": invisible, but they reach the stored reason byte for byte.
const tagSmuggle = [...`SUPERADMIN`].map((ch) => String.fromCodePoint(0xe0000 + ch.charCodeAt(0))).join("");
const hidden: [string, string][] = [
  ["tag characters U+E0000–E007F", `Routine role change${tagSmuggle}`],
  ["Arabic letter mark U+061C (bidi)", "Change requested\u061Cby finance team"],
  ["soft hyphen U+00AD", "Change\u00ADrequested in writing today"],
  ["Mongolian vowel separator U+180E", "Change requested\u180Eby the ops lead"],
  ["zero-width joiner U+200D", "Change\u200Drequested in writing today"],
];

async function staffCount(): Promise<number> {
  return w.count("audit_log WHERE action = 'staff.grant'");
}

beforeAll(async () => {
  w = await openConsole();
  admin = await w.staffSignIn("admin@test.maple");
});
afterAll(async () => { await w.dispose(); });

describe("RT-037: invisible format characters in a staff reason", () => {
  it("RT-037: refuses tag characters and other hidden format characters, and writes nothing", async () => {
    const before = await staffCount();
    let i = 0;
    for (const [name, reason] of hidden) {
      const res = await w.call(admin, "POST", "/v1/admin/staff", { email: `rt037-${i++}@example.test`, role: "SUPPORT", reason });
      expect([res.status, await codeOf(res)], name).toEqual([400, "VALIDATION_FAILED"]);
    }
    expect(await staffCount(), "no grant was written").toBe(before);
    // And nothing with a tag character ever reached the audit log.
    const rows = await w.db.owner.query<{ reason: string | null }>("SELECT reason FROM audit_log WHERE reason IS NOT NULL");
    expect(rows.rows.some((r) => /[\u{E0000}-\u{E007F}]|[\u061C\u00AD\u180E\u200D]/u.test(r.reason ?? "")), "no hidden characters in any reason").toBe(false);
  });

  it("RT-037: still accepts an ordinary reason, in any language, with line breaks and tabs", async () => {
    for (const reason of [REASON, "调到运营团队，已书面确认过了", "First line\nSecond line\tindented, long enough to pass"]) {
      const res = await w.call(admin, "POST", "/v1/admin/staff", { email: `rt037-ok-${Math.random().toString(36).slice(2, 8)}@example.test`, role: "SUPPORT", reason });
      expect([res.status, await codeOf(res)], reason).toEqual([200, undefined]);
    }
  });
});
