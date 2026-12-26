// What a person does with a suggestion (09 §9) on real Postgres: who sees it, who may put it away, and that "Apply" is
// the person's own exception action (same role rule, same second proof, same audit row) and nothing the model does.
import { applySuggestion, dismissSuggestion, readCaseSuggestion, readSuggestion, suggestForExceptions, type AdminDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { memoryLogger } from "@maple/observability";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { actorAt, clearAssistant, jobDeps, placedOrder, raise, runsFor, scripted, setAssistantSwitch, STAFF } from "./assistantOps.fixture.ts";
import { harness, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let admin: AdminDeps;
let orderId: string;
const REASON = "checked the provider dashboard first";

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
  admin = { ...h.sys, requireMfa: true };
  orderId = await placedOrder(db, h, 811);
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => { await clearAssistant(db); await setAssistantSwitch(db, true); });

/** An exception with a suggestion written for it; returns both ids. */
async function suggested(type: string, step: string, details: Record<string, unknown> = {}): Promise<{ x: string; id: string }> {
  const x = await raise(db, h, orderId, type, details);
  await suggestForExceptions(jobDeps(h, scripted(step).suggester));
  const run = (await runsFor(db, x)).at(-1);
  if (!run) throw new Error("no run");
  return { x, id: String(run["id"]) };
}
const audits = async (action: string) => (await db.owner.query<{ actor_id: string; target_id: string; after: Record<string, unknown> | null; reason: string | null }>(
  "SELECT actor_id, target_id, after, reason FROM audit_log WHERE action = $1 ORDER BY id", [action])).rows;

describe("reading a suggestion (09 §9)", () => {
  it("shows the newest suggestion, with its step only to someone who may act on the item", async () => {
    const { x, id } = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    const seen = await readSuggestion(admin, actorAt(h, "OPS"), x);
    expect(Object.keys(seen.suggestion ?? {}).sort()).toEqual(["applied", "apply", "created_at", "exception_id", "id", "may_act", "model", "stale", "text"]); // the contract's fields, no more
    expect(seen.suggestion?.created_at).toBe(h.clock.now().toISOString());
    expect(seen.suggestion).toMatchObject({ id, exception_id: x, text: "The records show one open item. Check it against the provider.", model: "test-model", stale: false, apply: "requery_payment", applied: false, may_act: true });
    expect((await readSuggestion(admin, actorAt(h, "FINANCE"), x)).suggestion).toMatchObject({ apply: "requery_payment", may_act: true }); // a payment item is FINANCE's too
    expect((await readSuggestion(admin, actorAt(h, "ADMIN"), x)).suggestion).toMatchObject({ apply: "requery_payment", may_act: true });
    expect((await readSuggestion(admin, actorAt(h, "SUPPORT"), x)).suggestion).toMatchObject({ id, apply: null, may_act: false }); // may read, may not act
  });

  it("no suggestion: an item nobody wrote about, the switch off, an unknown id", async () => {
    const bare = await raise(db, h, orderId, "LATE_ORDER");
    expect(await readSuggestion(admin, actorAt(h, "OPS"), bare)).toEqual({ suggestion: null });
    const { x } = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    await setAssistantSwitch(db, false);
    expect(await readSuggestion(admin, actorAt(h, "OPS"), x)).toEqual({ suggestion: null });
    await setAssistantSwitch(db, true);
    await expect(readSuggestion(admin, actorAt(h, "OPS"), "00000000-0000-7000-8000-00000000dead")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(readSuggestion(admin, actorAt(h, "OPS"), "x' OR 1=1 --")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("a suggestion written for earlier facts says so and offers no step", async () => {
    const { x } = await suggested("DELIVERY_NO_COURIER", "redispatch");
    await db.owner.query("UPDATE order_exceptions SET details = details || '{\"last_redispatch_at\":\"2027-01-15T17:05:00Z\"}', version = version + 1 WHERE id = $1", [x]);
    expect((await readSuggestion(admin, actorAt(h, "OPS"), x)).suggestion).toMatchObject({ stale: true, apply: null, applied: false, may_act: true });
    await db.owner.query("UPDATE order_exceptions SET details = '{}', status = 'RESOLVED', version = version + 1 WHERE id = $1", [x]);
    expect((await readSuggestion(admin, actorAt(h, "OPS"), x)).suggestion).toMatchObject({ stale: false, apply: null }); // closed: nothing left to apply
  });
});

describe("dismissing a suggestion (09 §9)", () => {
  it("whoever may act on the item puts it away; it is kept in the run log with who and when, and audited once", async () => {
    const { x, id } = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    await expect(dismissSuggestion(admin, actorAt(h, "SUPPORT"), id)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    expect((await runsFor(db, x))[0]).toMatchObject({ dismissed_by: null, dismissed_at: null });

    expect(await dismissSuggestion(admin, actorAt(h, "OPS"), id)).toEqual({ suggestion: null });
    expect((await runsFor(db, x))[0]).toMatchObject({ id, outcome: "SUGGESTED", dismissed_by: STAFF.ops, dismissed_at: h.clock.now(), suggestion: "The records show one open item. Check it against the provider." });
    expect(await readSuggestion(admin, actorAt(h, "OPS"), x)).toEqual({ suggestion: null });
    expect(await dismissSuggestion(admin, actorAt(h, "ADMIN"), id)).toEqual({ suggestion: null }); // twice changes nothing
    expect((await runsFor(db, x))[0]).toMatchObject({ dismissed_by: STAFF.ops });
    const mine = (await audits("assistant.suggestion.dismiss")).filter((a) => a.target_id === id);
    expect(mine).toEqual([{ actor_id: STAFF.ops, target_id: id, after: { exception_id: x }, reason: null }]);
  });

  it("a dismissed suggestion does not come back until the item's facts change", async () => {
    const x = await raise(db, h, orderId, "PAYMENT_UNKNOWN");
    const model = scripted("requery_payment");
    const deps = jobDeps(h, model.suggester);
    await suggestForExceptions(deps);
    await dismissSuggestion(admin, actorAt(h, "OPS"), String((await runsFor(db, x))[0]?.["id"]));
    await suggestForExceptions(deps);
    expect(model.asked).toHaveLength(1);
    expect(await readSuggestion(admin, actorAt(h, "OPS"), x)).toEqual({ suggestion: null });
    h.clock.advance(5 * 60_000); // the next tick
    await db.owner.query("UPDATE order_exceptions SET details = '{\"last_requery\":\"requires_capture\"}', version = version + 1 WHERE id = $1", [x]);
    await suggestForExceptions(deps);
    expect((await readSuggestion(admin, actorAt(h, "OPS"), x)).suggestion).toMatchObject({ stale: false, apply: "requery_payment" });
  });

  it("unknown ids and the switch off look the same: not found", async () => {
    const { id } = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    await expect(dismissSuggestion(admin, actorAt(h, "OPS"), "00000000-0000-7000-8000-00000000dead")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(dismissSuggestion(admin, actorAt(h, "OPS"), "nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await setAssistantSwitch(db, false);
    await expect(dismissSuggestion(admin, actorAt(h, "OPS"), id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(applySuggestion(admin, actorAt(h, "OPS"), id, { action: "requery_payment", reason: REASON })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("applying a suggestion (09 §9)", () => {
  it("is the person's own exception action: role, second proof and audit as on the sheet, then the run says who applied it", async () => {
    const { x, id } = await suggested("PAYMENT_UNKNOWN", "requery_payment", { effect: "payment.capture" });
    const offered = async () => (await runsFor(db, x))[0];

    // Only the step that was offered, never another action through this door.
    await expect(applySuggestion(admin, actorAt(h, "OPS"), id, { action: "resolve", expected_version: 0, code: "OTHER", note: "closing it through the suggestion" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(applySuggestion(admin, actorAt(h, "OPS"), id, { action: "redispatch", expected_version: 0, reason: REASON })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    // The same role rule as the sheet's button.
    await expect(applySuggestion(admin, actorAt(h, "SUPPORT"), id, { action: "requery_payment", reason: REASON })).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    // The same second proof: a session that has not proved itself lately is asked to.
    await expect(applySuggestion(admin, { ...actorAt(h, "OPS"), recentAuthAt: null }, id, { action: "requery_payment", reason: REASON })).rejects.toMatchObject({ code: "STEP_UP_REQUIRED" });
    expect(await offered()).toMatchObject({ action_status: "OFFERED", approved_by: null });
    expect(await audits("exception.requery_payment")).toEqual([]);

    const result = await applySuggestion(admin, actorAt(h, "OPS"), id, { action: "requery_payment", reason: REASON });
    expect(result.exception).toMatchObject({ id: x, type: "PAYMENT_UNKNOWN" });
    expect(result.requery).toBeDefined();
    expect(await offered()).toMatchObject({ action: "requery_payment", action_status: "APPLIED", approved_by: STAFF.ops });
    // The action's own audit row carries the person's reason; the suggestion's row says which run it came from.
    expect(await audits("exception.requery_payment")).toMatchObject([{ actor_id: STAFF.ops, target_id: orderId, reason: REASON }]);
    expect((await audits("assistant.suggestion.apply")).filter((a) => a.target_id === id)).toEqual([{ actor_id: STAFF.ops, target_id: id, after: { exception_id: x, step: "requery_payment" }, reason: null }]);

    // The item changed (the provider's answer is on it now): the old words are marked, and cannot be applied twice.
    expect((await readSuggestion(admin, actorAt(h, "OPS"), x)).suggestion).toMatchObject({ id, stale: true, apply: null, applied: true });
    await expect(applySuggestion(admin, actorAt(h, "OPS"), id, { action: "requery_payment", reason: REASON })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await audits("exception.requery_payment")).toHaveLength(1);
  });

  it("refuses when the item changed or was closed since the suggestion was written, and nothing is carried out", async () => {
    const before = (await audits("exception.requery_payment")).length;
    // Closed by someone else, with the same facts: a re-query carries no version, so only this check stops it.
    const closed = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    await db.owner.query("UPDATE order_exceptions SET status = 'RESOLVED', resolved_at = $2, version = version + 1 WHERE id = $1", [closed.x, h.clock.now()]);
    await expect(applySuggestion(admin, actorAt(h, "OPS"), closed.id, { action: "requery_payment", reason: REASON })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    // New facts on an open item.
    await clearAssistant(db);
    const moved = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    await db.owner.query("UPDATE order_exceptions SET details = '{\"last_requery\":\"requires_capture\"}', version = version + 1 WHERE id = $1", [moved.x]);
    await expect(applySuggestion(admin, actorAt(h, "OPS"), moved.id, { action: "requery_payment", reason: REASON })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    // The version the person saw is not the item's any more: the action's own check, through this door too.
    await clearAssistant(db);
    const taken = await suggested("POS_UNKNOWN", "mark_pos_confirmed");
    await db.owner.query("UPDATE order_exceptions SET status = 'IN_PROGRESS', assigned_to = $2, version = version + 1 WHERE id = $1", [taken.x, STAFF.admin]);
    await expect(applySuggestion(admin, actorAt(h, "OPS"), taken.id, { action: "mark_pos_confirmed", expected_version: 0, reason: REASON })).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    expect((await runsFor(db, taken.x))[0]).toMatchObject({ action_status: "OFFERED", approved_by: null });
    expect(await audits("exception.requery_payment")).toHaveLength(before);
  });

  it("an action that was carried out is never reported as failed because the run could not be marked", async () => {
    const { x, id } = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    const logger = memoryLogger();
    h.clock.advance(2 * 60_000);
    // One write short of the limit a minute: the action's own audit row is the last that fits.
    await db.owner.query(
      `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, channel, action, target_kind, target_id, request_id)
       SELECT $1, 'ADMIN', $2, 'admin', 'test.write', 'test', 'test', 'req_test' FROM generate_series(1, 59)`, [h.clock.now(), STAFF.ops]);
    const result = await applySuggestion({ ...admin, logger }, actorAt(h, "OPS"), id, { action: "requery_payment", reason: REASON });
    expect(result.requery).toBeDefined();
    expect((await runsFor(db, x))[0]).toMatchObject({ action_status: "OFFERED" });
    expect(logger.lines.filter((l) => l["msg"] === "assistant.apply_not_recorded")).toMatchObject([{ level: "error", run_id: id, exception_id: x }]);
    h.clock.advance(2 * 60_000);
  });

  it("a dismissed suggestion, and one that offers no step, cannot be applied", async () => {
    const a = await suggested("PAYMENT_UNKNOWN", "requery_payment");
    await dismissSuggestion(admin, actorAt(h, "OPS"), a.id);
    await expect(applySuggestion(admin, actorAt(h, "OPS"), a.id, { action: "requery_payment", reason: REASON })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const b = await suggested("POS_UNKNOWN", "none");
    await expect(applySuggestion(admin, actorAt(h, "OPS"), b.id, { action: "mark_pos_confirmed", expected_version: 0, reason: REASON })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect((await db.owner.query("SELECT pos_status FROM orders WHERE id = $1", [orderId])).rows[0]?.pos_status).not.toBe("SUBMITTED");
  });
});

describe("the suggestion on a support case (09 §9)", () => {
  const CASE = "00000000-0000-7000-8000-0000000c0001";
  const WORDS = "My drink was missing. Call me at 416-555-0100, Wei.";
  beforeEach(async () => {
    await db.owner.query("DELETE FROM support_cases WHERE id = $1", [CASE]);
    await db.owner.query("INSERT INTO support_cases (id, order_id, store_id, category, channel, description, created_at) VALUES ($1, $2, $3, 'MISSING_ITEM', 'WEB', $4, $5)", [CASE, orderId, seedIds.bobaLab, WORDS, h.clock.now()]);
  });

  it("shows the suggestion of the report's queue item, to the people who work cases; SUPPORT may dismiss it", async () => {
    const x = await raise(db, h, orderId, "CUSTOMER_REPORT", { category: "MISSING_ITEM" });
    const model = scripted("none");
    await suggestForExceptions(jobDeps(h, model.suggester));
    // What the customer typed stays out of everything the model reads.
    expect(Object.values(model.read[0] ?? {}).map((r) => r.text).join("\n")).not.toMatch(/drink was missing|416-555-0100/);
    const seen = await readCaseSuggestion(admin, actorAt(h, "SUPPORT"), CASE);
    expect(seen.suggestion).toMatchObject({ exception_id: x, apply: null, may_act: true });
    // FINANCE does not open cases: the same answer as for a case that does not exist.
    await expect(readCaseSuggestion(admin, actorAt(h, "FINANCE"), CASE)).rejects.toMatchObject({ code: "NOT_FOUND", message: "Case not found" });
    await expect(readCaseSuggestion(admin, actorAt(h, "SUPPORT"), "00000000-0000-7000-8000-00000000dead")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await dismissSuggestion(admin, actorAt(h, "SUPPORT"), String(seen.suggestion?.id))).toEqual({ suggestion: null });
    expect(await readCaseSuggestion(admin, actorAt(h, "SUPPORT"), CASE)).toEqual({ suggestion: null });
  });

  it("an allergy report has its own item: another kind's suggestion is not shown on it", async () => {
    await raise(db, h, orderId, "CUSTOMER_REPORT");
    await suggestForExceptions(jobDeps(h, scripted("none").suggester));
    await db.owner.query("UPDATE support_cases SET category = 'ALLERGY', version = version + 1 WHERE id = $1", [CASE]);
    expect(await readCaseSuggestion(admin, actorAt(h, "OPS"), CASE)).toEqual({ suggestion: null });
  });
});
