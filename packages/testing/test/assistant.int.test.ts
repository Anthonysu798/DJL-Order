// The console's assistant on real Postgres (09 §9a): ADMIN only, behind its switch, bounded per person, audited without
// the words, and the model is handed figures that hold no customer.
import type { AssistantRequest, OpsAssistant } from "@maple/adapters";
import { AssistantError } from "@maple/adapters";
import { askAssistant, readAssistantStatus, type AdminActor, type AssistantDeps } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { harness, type Harness } from "./paymentsFlow.fixture.ts";

let db: TestDb;
let h: Harness;
let asked: AssistantRequest[];
let fail: AssistantError | null;
const model: OpsAssistant = {
  kind: "model",
  answer(request) {
    asked.push(request);
    if (fail) return Promise.reject(fail);
    return Promise.resolve({ text: "Two orders are waiting.", model: "test-model", outcome: "ANSWERED", inputTokens: 10, outputTokens: 5 });
  },
};
const as = (role: AdminActor["role"], id = "00000000-0000-7000-8000-000000000005"): AdminActor => ({ userId: id, role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now() });
const deps = (assistant: OpsAssistant | null = model): AssistantDeps => ({ ...h.sys, requireMfa: true, env: "ci", assistant });
const setSwitch = (on: boolean) => db.owner.query("UPDATE capabilities SET enabled = $1 WHERE key = 'ops.ai_assistant' AND scope_kind = 'GLOBAL'", [on]);
const ASK = { question: "What is waiting?", history: [] };

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  h = harness(db);
});
afterAll(async () => { await db.dispose(); });
beforeEach(async () => { asked = []; fail = null; await setSwitch(true); });

describe("console assistant (09 §9a)", () => {
  it("only an ADMIN may ask or see whether it is on", async () => {
    for (const role of ["SUPPORT", "OPS", "FINANCE"] as const) {
      await expect(askAssistant(deps(), as(role), ASK)).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
      await expect(readAssistantStatus(deps(), as(role))).rejects.toMatchObject({ code: "ROLE_NOT_ALLOWED" });
    }
    expect(asked).toEqual([]);
  });

  it("answers from the live figures, which hold no customer", async () => {
    const answer = await askAssistant(deps(), as("ADMIN"), { question: "What is waiting?", history: [{ role: "assistant", text: "stray" }, { role: "user", text: "Earlier" }, { role: "assistant", text: "Reply" }] });
    expect(answer).toMatchObject({ answer: "Two orders are waiting.", outcome: "ANSWERED", model: "test-model" });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.history).toEqual([{ role: "user", text: "Earlier" }, { role: "assistant", text: "Reply" }]);
    const facts = JSON.parse(asked[0]?.facts ?? "{}") as Record<string, unknown>;
    expect(Object.keys(facts).sort()).toEqual(["database", "live", "outbox"]);
    expect(asked[0]?.facts).not.toMatch(/@|\+1\d{10}|guest\d+/); // no email, phone or guest name
  });

  it("the switch off means not found, and nothing is sent", async () => {
    await setSwitch(false);
    expect(await readAssistantStatus(deps(), as("ADMIN"))).toEqual({ state: "OFF" });
    await expect(askAssistant(deps(), as("ADMIN"), ASK)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(asked).toEqual([]);
  });

  it("says so when no model is connected", async () => {
    expect(await readAssistantStatus(deps(null), as("ADMIN"))).toEqual({ state: "NOT_CONNECTED" });
    await expect(askAssistant(deps(null), as("ADMIN"), ASK)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    expect(await readAssistantStatus(deps(), as("ADMIN"))).toEqual({ state: "READY" });
  });

  it("records that someone asked, never what", async () => {
    await askAssistant(deps(), { ...as("ADMIN"), requestId: "req_record" }, { question: "Is Jane Doe's order late?", history: [] });
    const { rows } = await db.owner.query("SELECT target_id, after::text AS after, reason FROM audit_log WHERE action = 'assistant.ask' AND request_id = 'req_record'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ target_id: "ops-assistant-v1", reason: null });
    expect(JSON.parse(rows[0].after as string)).toEqual({ mode: "model", question_chars: 25, history_turns: 0 });
    expect(rows[0].after).not.toContain("Jane");
  });

  it("stops one person after twenty questions in five minutes, before anything is sent", async () => {
    const who = "00000000-0000-7000-8000-000000000006"; // its own count: the log is append-only, so earlier tests stay in it
    await db.owner.query(
      `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, channel, action, target_kind, target_id, request_id)
       SELECT $1::timestamptz - (g * interval '70 seconds' / 20), 'ADMIN', $2, 'admin', 'assistant.ask', 'assistant', 'ops-assistant-v1', 'req_fill' FROM generate_series(1, 20) g`, [h.clock.now(), who]);
    await expect(askAssistant(deps(), as("ADMIN", who), ASK)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(asked).toEqual([]);
  });

  it("RT-035: questions sent at the same moment are counted one at a time: twenty pass, the rest wait", async () => {
    const who = "00000000-0000-7000-8000-000000000007"; // its own count
    const results = await Promise.all(Array.from({ length: 28 }, () => askAssistant(deps(), as("ADMIN", who), ASK).then(() => "ok", (e: { code?: string }) => e.code)));
    expect(results.filter((r) => r === "ok")).toHaveLength(20);
    expect(results.filter((r) => r === "RATE_LIMITED")).toHaveLength(8);
    expect(asked).toHaveLength(20);
  });

  it("a provider failure is a plain message without the provider's words", async () => {
    fail = new AssistantError("UNAVAILABLE", 529);
    const failed = await askAssistant(deps(), as("ADMIN"), ASK).catch((e: unknown) => e);
    expect(failed).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
    fail = new AssistantError("BUSY", 429);
    await expect(askAssistant(deps(), as("ADMIN"), ASK)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
