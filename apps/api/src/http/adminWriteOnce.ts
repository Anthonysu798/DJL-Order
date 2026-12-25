// The console's writes, once per Idempotency-Key (09 §12, AGENTS §5). Part of the gate, so a new route can't forget it:
// every POST, PUT, PATCH and DELETE under /v1/admin needs the header, the same key with the same words gets the first
// answer back (header `Idempotent-Replayed: true`) without running the handler or writing a second audit row, and the
// same key with other words is 409 IDEMPOTENCY_CONFLICT. How the first request ended decides about its key:
//   2xx  the answer is kept,
//   4xx  a refusal, nothing was done: the key is given back, so the console can answer the second step and send again,
//   5xx  nobody knows whether the change was committed: the key stays taken until the claim lapses (AGENTS §5).
import { AppError } from "@maple/contracts";
import { claimAdminWrite, settleAdminWrite, type AdminDeps, type AdminWrite, type PlatformRole, type StoredAnswer } from "@maple/core";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ActorOf, AdminCtx } from "./adminActor.ts";
import { answerNow } from "./adminAnswerNow.ts";

const WRITES: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Writes whose answer is never kept; each runs again when it is sent again, as before. Adding a line here is a decision. */
export const ANSWER_NOT_KEPT: readonly RegExp[] = [
  /^\/v1\/admin\/mfa\//, // secrets shown once, single-use codes, and the answer is a new session cookie
  /^\/v1\/admin\/sessions(\/|$)/, // ending a session twice ends it once; the answer clears cookies
  /^\/v1\/admin\/orders\/[^/]+\/reveal-pii$/, // a customer's phone or email: every showing is its own audit row
  /^\/v1\/admin\/privacy-requests\/[^/]+\/actions$/, // the export is everything we hold about a person, shown once
  /^\/v1\/admin\/support\//, // answers carry the customer's words; messages have their own key in core
  /^\/v1\/admin\/assistant\/ask$/, // nothing asked and nothing answered is stored (09 §9a); applying a suggestion is kept, like the sheet's own action
  /^\/v1\/admin\/notices\/read$/, // one person's read marks: marking twice is marking once (09 §17)
  /^\/v1\/admin\/orders\/[^/]+\/refunds\/preview$/, // a question sent as POST: it changes nothing
];
/** Refunds, cancellations, credits and fees: remembered for 30 days. */
const MONEY = /^\/v1\/admin\/(orders|growth|fee-policies)(\/|$)/;

export const answerKept = (method: string, path: string): boolean => WRITES.has(method) && !ANSWER_NOT_KEPT.some((p) => p.test(path));

/** The body as the handler will read it (Hono keeps what was read). Words that are not JSON are compared as they came. */
async function bodyOf(c: AdminCtx): Promise<unknown> {
  const text = await c.req.text();
  if (text === "") return null;
  try { return JSON.parse(text) as unknown; } catch { return text; }
}

export interface OnceOnly {
  /** Before the handler. A Response is the first answer again: send it and stop. Otherwise the key is taken, or the
   *  request is not one whose answer is kept. */
  begin(c: AdminCtx, who: { readonly userId: string; readonly role: PlatformRole }): Promise<{ readonly write: AdminWrite | null; readonly replay: Response | null }>;
  /** After the handler, also one that threw: Hono's error handler has made its answer by then (errors.ts). */
  end(c: AdminCtx, write: AdminWrite): Promise<void>;
}

function again(c: AdminCtx, stored: StoredAnswer): Response {
  c.header("Idempotent-Replayed", "true");
  c.header("Cache-Control", "no-store");
  if (stored.body === null) return c.body(null, stored.status as 204);
  return c.json(stored.body, stored.status as ContentfulStatusCode);
}

export function adminWriteOnce(deps: AdminDeps, actorOf: ActorOf): OnceOnly {
  return {
    async begin(c, who) {
      if (!answerKept(c.req.method, c.req.path)) return { write: null, replay: null };
      const key = c.req.header("idempotency-key");
      if (!key) throw new AppError("VALIDATION_FAILED", "Idempotency-Key header is required (8–128 of letters, digits, _ . : -)", { fields: [{ path: "Idempotency-Key", code: "required" }] });
      // The role is part of the request: an answer made for an ADMIN is not handed to the same person in a lesser role.
      const request = { method: c.req.method, path: c.req.path, query: new URL(c.req.url).search, role: who.role, body: await bodyOf(c) };
      const write: AdminWrite = { userId: who.userId, key, request, money: MONEY.test(c.req.path), at: deps.clock.now() };
      const stored = await claimAdminWrite(deps, write);
      if (!stored) return { write, replay: null };
      const read = answerNow(c.req.path);
      return { write: null, replay: again(c, read ? { status: stored.status, body: await read(deps, await actorOf(c)) } : stored) };
    },
    async end(c, write) {
      const { status } = c.res;
      const refused = status >= 400 && status < 500;
      const kept = status >= 200 && status < 300 ? await answerOf(c.res, answerNow(c.req.path) !== null) : null;
      if (!refused && !kept) {
        c.get("log")?.warn("admin.idempotency_outcome_unknown", { status, route: c.req.routePath });
        return;
      }
      try {
        await settleAdminWrite(deps, write, kept);
      } catch (err) {
        // The change itself is done and answered. The claim lapses by itself; until then the same key answers 409.
        c.get("log")?.error("admin.idempotency_settle_failed", { err, route: c.req.routePath });
      }
    },
  };
}

/** What to keep of a 2xx answer: its JSON, or only the status when it is empty or read again on a repeat. An answer in
 *  another form can't be kept: null, and its key stays taken like one whose outcome is unknown. */
async function answerOf(res: Response, readAgain: boolean): Promise<StoredAnswer | null> {
  if (readAgain || res.status === 204 || res.body === null) return { status: res.status, body: null };
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) return null;
  try { return { status: res.status, body: (await res.clone().json()) as unknown }; } catch { return null; }
}
