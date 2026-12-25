// Shared setup for the scheduled assistant's integration tests (09 §9): a real order with a real customer on it, an
// exception raised about it, and a stand-in for the model that does what a model would (asks for reads, then writes).
// Nothing here reaches a network: the stand-in is a function in this process.
import type { OpsSuggester, SuggestReply, SuggestRequest } from "@maple/adapters";
import type { AdminActor, SuggestDeps } from "@maple/core";
import { memoryLogger } from "@maple/observability";
import type { TestDb } from "../src/index.ts";
import { deliver, guestReadyToPay, orderFor, seedIds, type Harness } from "./paymentsFlow.fixture.ts";

export const STAFF = { admin: "00000000-0000-7000-8000-000000000005", ops: "00000000-0000-7000-8000-000000000006", support: "00000000-0000-7000-8000-000000000007", finance: "00000000-0000-7000-8000-000000000008" };
export const actorAt = (h: Harness, role: AdminActor["role"]): AdminActor => ({
  userId: role === "ADMIN" ? STAFF.admin : role === "OPS" ? STAFF.ops : role === "SUPPORT" ? STAFF.support : STAFF.finance, role, requestId: "req_test", ip: "127.0.0.1", recentAuthAt: h.clock.now(),
});

/** A paid-for order at Boba Lab: authorized, with the guest's name, phone and email on it. */
export async function placedOrder(db: TestDb, h: Harness, n: number): Promise<string> {
  const c = await guestReadyToPay(h, n);
  await deliver(h, h.mock.simulateConfirm(c.clientSecret, "authorize"));
  const o = await orderFor(db.owner, c.checkoutId);
  if (!o) throw new Error("no order");
  return o.id;
}

export async function raise(db: TestDb, h: Harness, orderId: string | null, type: string, details: Record<string, unknown> = {}, severity = "P1"): Promise<string> {
  const now = h.clock.now();
  const { rows } = await db.owner.query<{ id: string }>(
    `INSERT INTO order_exceptions (id, order_id, store_id, type, severity, sla_due_at, details, created_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [orderId, seedIds.bobaLab, type, severity, new Date(now.getTime() + 30 * 60_000), JSON.stringify(details), now]);
  if (!rows[0]) throw new Error("no exception");
  return rows[0].id;
}

export type ReadResults = Record<string, { text: string; failed: boolean }>;

/** What a careful model does: reads the item, then the order it names, the restaurant and the providers. */
export async function readEverything(req: SuggestRequest): Promise<ReadResults> {
  const out: ReadResults = {};
  const run = async (name: string, input: unknown) => { const r = await req.read(name, input); out[name] = { text: r.text, failed: r.failed === true }; };
  await run("get_exception", {});
  const orderId = (JSON.parse(out["get_exception"]?.text ?? "{}") as { data?: { order_id?: string | null } }).data?.order_id ?? null;
  for (const r of req.reads) if (r.name !== "get_exception") await run(r.name, r.name === "get_order" ? { order_id: orderId } : {});
  return out;
}

export const reply = (text: string, over: Partial<SuggestReply> = {}): SuggestReply => ({ text, model: "test-model", outcome: "ANSWERED", inputTokens: 900, outputTokens: 60, readsMade: ["get_exception"], ...over });

export interface Scripted {
  readonly suggester: OpsSuggester;
  /** Every request the job made, in order. */
  readonly asked: SuggestRequest[];
  /** What the reads returned to the stand-in, per request. */
  readonly read: ReadResults[];
  /** What the stand-in does next; the default reads everything and suggests the step named here. */
  next: (req: SuggestRequest) => Promise<SuggestReply>;
}

export function scripted(step = "none"): Scripted {
  const s: Scripted = {
    asked: [], read: [],
    next: async (req) => { s.read.push(await readEverything(req)); return reply(`The records show one open item. Check it against the provider.\nStep: ${step}`, { readsMade: req.reads.map((r) => r.name) }); },
    suggester: { kind: "model", model: "test-model", suggest: (req) => { s.asked.push(req); return s.next(req); } },
  };
  return s;
}

export function jobDeps(h: Harness, suggester: OpsSuggester | null, monthlyTokenBudget = 10_000_000): SuggestDeps & { readonly logger: ReturnType<typeof memoryLogger> } {
  return { pool: h.sys.pool, clock: h.clock, logger: memoryLogger(), suggester, monthlyTokenBudget };
}

export const setAssistantSwitch = (db: TestDb, on: boolean) => db.owner.query("UPDATE capabilities SET enabled = $1 WHERE key = 'ops.ai_assistant' AND scope_kind = 'GLOBAL'", [on]);
/** The run log and the queue start empty: the seed's own exceptions would be asked about first. */
export const clearAssistant = async (db: TestDb) => { await db.owner.query("DELETE FROM ai_ops_runs"); await db.owner.query("DELETE FROM order_exceptions"); };
export const runsFor = async (db: TestDb, exceptionId: string) => (await db.owner.query<Record<string, unknown>>("SELECT * FROM ai_ops_runs WHERE exception_id = $1 ORDER BY created_at, id", [exceptionId])).rows;
