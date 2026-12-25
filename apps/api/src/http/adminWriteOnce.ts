// The console's writes, once per Idempotency-Key (09 §12, AGENTS §5). Part of the gate, so a new route can't forget it:
// every POST, PUT, PATCH and DELETE under /v1/admin needs the header, the same key with the same words gets the first
// answer back (header `Idempotent-Replayed: true`) without running the handler or writing a second audit row, and the
// same key with other words is 409 IDEMPOTENCY_CONFLICT. Only a 2xx answer is kept. A refusal gives the key back, so the
// console can answer the second step and send the same change again under the same key.
import { AppError } from "@maple/contracts";
import { claimAdminWrite, settleAdminWrite, type AdminDeps, type AdminWrite, type PlatformRole, type StoredAnswer } from "@maple/core";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AdminCtx } from "./adminActor.ts";

const WRITES: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Writes whose answer is never kept; each runs again when it is sent again, as before. Adding a line here is a decision. */
export const ANSWER_NOT_KEPT: readonly RegExp[] = [
  /^\/v1\/admin\/mfa\//, // secrets shown once, single-use codes, and the answer is a new session cookie
  /^\/v1\/admin\/sessions(\/|$)/, // ending a session twice ends it once; the answer clears cookies
  /^\/v1\/admin\/orders\/[^/]+\/reveal-pii$/, // a customer's phone or email: every showing is its own audit row
  /^\/v1\/admin\/privacy-requests\/[^/]+\/actions$/, // the export is everything we hold about a person, shown once
  /^\/v1\/admin\/support\//, // answers carry the customer's words; messages have their own key in core
  /^\/v1\/admin\/assistant\//, // nothing asked and nothing answered is stored (09 §9a)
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
  /** After the handler: keep a 2xx answer, give the key back for anything else. */
  end(c: AdminCtx, write: AdminWrite): Promise<void>;
}

function again(c: AdminCtx, stored: StoredAnswer): Response {
  c.header("Idempotent-Replayed", "true");
  c.header("Cache-Control", "no-store");
  if (stored.body === null) return c.body(null, stored.status as 204);
  return c.json(stored.body, stored.status as ContentfulStatusCode);
}

export function adminWriteOnce(deps: Pick<AdminDeps, "pool" | "clock">): OnceOnly {
  return {
    async begin(c, who) {
      if (!answerKept(c.req.method, c.req.path)) return { write: null, replay: null };
      const key = c.req.header("idempotency-key");
      if (!key) throw new AppError("VALIDATION_FAILED", "Idempotency-Key header is required (8–128 of letters, digits, _ . : -)", { fields: [{ path: "Idempotency-Key", code: "required" }] });
      // The role is part of the request: an answer made for an ADMIN is not handed to the same person in a lesser role.
      const request = { method: c.req.method, path: c.req.path, query: new URL(c.req.url).search, role: who.role, body: await bodyOf(c) };
      const write: AdminWrite = { userId: who.userId, key, request, money: MONEY.test(c.req.path), at: deps.clock.now() };
      const stored = await claimAdminWrite(deps, write);
      return stored ? { write: null, replay: again(c, stored) } : { write, replay: null };
    },
    async end(c, write) {
      const kept = !c.error && c.res.status >= 200 && c.res.status < 300 ? await answerOf(c.res) : null;
      try {
        await settleAdminWrite(deps, write, kept);
      } catch (err) {
        // The change itself is done and answered. The claim lapses by itself; until then the same key answers 409.
        c.get("log")?.error("admin.idempotency_settle_failed", { err, route: c.req.routePath });
      }
    },
  };
}

/** What to keep of a 2xx answer: its JSON, or nothing for an empty one. An answer in another form is not kept. */
async function answerOf(res: Response): Promise<StoredAnswer | null> {
  if (res.status === 204 || res.body === null) return { status: res.status, body: null };
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) return null;
  try { return { status: res.status, body: (await res.clone().json()) as unknown }; } catch { return null; }
}
