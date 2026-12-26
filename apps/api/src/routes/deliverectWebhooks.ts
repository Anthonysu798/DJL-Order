// Deliverect's messages (specs/02 §10.5): one address per kind, the same for every restaurant; the message names its link.
// The signature covers the exact bytes and is checked first. Deliverect never sends a message again once we answered
// anything (https://developers.deliverect.com/page/retry-policy), so it is written down before the answer goes out.
// - Status updates carry their own id, status and time: together the event id, so a second one is a no-op (S8 compares them).
// - Menus, sold-out lists and busy mode carry neither id nor time: the same bytes twice in a row within ten minutes are a
//   repeat and do nothing, while "A, then B, then A again" ends with A (core/pos/recordStateMessage.ts).
// - Without our own signing secret only test restaurants are listened to (`testStoresOnly`): Deliverect's staging signs with
//   an id that is in the message, so anybody could have written it.
import { applyDeliverectBusy, currentStoreState, knowsDeliverectLink, MENU_EVENT, recordPosWebhook, recordStateMessage, registerDeliverect, SOLD_OUT_EVENT, stateMessageFailed, type TillMessage, type TillMessageKind } from "@maple/core";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import type { Context } from "hono";
import { sendError, type ApiVariables } from "../http/middleware/index.ts";
import { visitorOf } from "../http/clientIp.ts";
import { knockGate } from "../http/knockGate.ts";
import type { DeliverectServices } from "../http/tillServices.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;

const BASE = "/v1/webhooks/deliverect";
const PATHS = { REGISTER: `${BASE}/register`, MENU: `${BASE}/menu`, STATUS: `${BASE}/status`, SNOOZE: `${BASE}/sold-out`, BUSY: `${BASE}/busy` } as const satisfies Record<TillMessageKind, string>;
/** A big menu with pictures, tags and nutrition is a few MB; what we keep of it is far smaller. */
const MENU_MAX_BYTES = 8 * 1024 * 1024;
export const isTillMenu = (method: string, path: string): boolean => method === "POST" && path === PATHS.MENU;
export const tillMenuLimit = bodyLimit({ maxSize: MENU_MAX_BYTES, onError: (c) => sendError(c, "PAYLOAD_TOO_LARGE", "This menu is too large") });

export const isPosError = (e: unknown): boolean => e instanceof Error && e.name === "PosAdapterError";

interface Deps { readonly clock: { now(): Date }; readonly livemode: boolean; readonly trustedIpHeader: string | null }

export function deliverectWebhookRoutes(app: App, d: DeliverectServices, deps: Deps): void {
  // Without our secret (staging) every message has to be looked up before it can be refused: strangers get few of those (RT-080).
  if (d.link.testStoresOnly) {
    const gate = knockGate(deps.clock);
    app.use(`${BASE}/*`, async (c, next) => {
      const from = visitorOf(c, deps.trustedIpHeader) ?? "unknown";
      const knock = gate.enter(from, "");
      if (!knock) return c.json({ received: false }, 429);
      try { await next(); } finally { knock.done(c.res.status === 200 || c.error ? "UNKNOWN" : "REFUSED"); }
      return undefined;
    });
  }
  /** The checked message, or the refusal to send back. */
  async function take<K extends TillMessageKind>(c: Ctx, kind: K): Promise<{ readonly raw: Uint8Array; readonly m: Extract<TillMessage, { kind: K }> } | null> {
    const raw = new Uint8Array(await c.req.arrayBuffer());
    try {
      const m = d.read(kind, raw, c.req.raw.headers);
      return m.kind === kind ? { raw, m: m as Extract<TillMessage, { kind: K }> } : null;
    } catch (error) {
      if (!isPosError(error)) throw error;
      const refused = (error as { kind?: string }).kind === "BAD_SIGNATURE";
      c.get("log")?.warn(refused ? "webhook.signature_rejected" : "webhook.unreadable", { route: c.req.path, why: (error as Error).message });
      return null;
    }
  }
  const no = (c: Ctx) => c.json({ received: false }, 400);
  const noted = (c: Ctx, type: string, fresh: boolean): void => { c.get("log")?.info("webhook.received", { event_type: type, duplicate: !fresh }); };
  /** Null: a repeat, to be answered and not acted on. */
  const state = async (c: Ctx, rawBody: Uint8Array, type: string, linkId: string, extra: Record<string, unknown>) => {
    const id = await recordStateMessage(d.link.pool, { type, linkId, livemode: deps.livemode, rawBody, extra }, deps.clock.now());
    noted(c, type, id !== null);
    return id;
  };

  app.post(PATHS.REGISTER, async (c) => {
    const got = await take(c, "REGISTER");
    if (!got) return no(c);
    // Any customer of Deliverect can press Register, and without our secret anybody can sign: a refusal leaves no row (RT-040).
    if (!await registerDeliverect(d.link, got.m)) return no(c);
    // Written down for the record, never with the code. What it does is safe to do twice: a code works once.
    await state(c, got.raw, "deliverect.register", got.m.linkId, { status: got.m.status });
    if (got.m.status !== "register") return c.json({}, 200);
    const url = (kind: TillMessageKind) => `${d.webhookBase}${PATHS[kind]}`;
    return c.json({ statusUpdateURL: url("STATUS"), menuUpdateURL: url("MENU"), snoozeUnsnoozeURL: url("SNOOZE"), busyModeURL: url("BUSY") }, 200);
  });

  app.post(PATHS.MENU, async (c) => {
    const got = await take(c, "MENU");
    if (!got || !await knowsDeliverectLink(d.link, got.m.linkId)) return no(c); // nobody's menu is not worth keeping
    await state(c, got.raw, MENU_EVENT, got.m.linkId, { menus: got.m.menus });
    return c.json({ success: true }, 200);
  });

  app.post(PATHS.STATUS, async (c) => {
    const got = await take(c, "STATUS");
    if (!got || !await knowsDeliverectLink(d.link, got.m.linkId, true)) return no(c);
    noted(c, "deliverect.status", await recordPosWebhook(d.link.pool, { // as app_system: this message is the news itself, so the request role may not write one (0068)
      provider: "deliverect", type: "deliverect.status", account: got.m.linkId, eventId: `status:${got.m.eventId}`.slice(0, 200), objectId: got.m.orderId, livemode: deps.livemode, rawBody: got.raw, extra: { step: got.m.step, status: got.m.status },
    }, deps.clock.now()));
    return c.json({}, 200);
  });

  app.post(PATHS.SNOOZE, async (c) => {
    const got = await take(c, "SNOOZE");
    if (!got || !await knowsDeliverectLink(d.link, got.m.linkId)) return no(c);
    await state(c, got.raw, SOLD_OUT_EVENT, got.m.linkId, { sold_out: { changes: got.m.changes, all: got.m.all } });
    return c.json({}, 200);
  });

  // Deliverect asks what the store is after the change, so this one is done before the answer.
  app.post(PATHS.BUSY, async (c) => {
    const got = await take(c, "BUSY");
    if (!got || !await knowsDeliverectLink(d.link, got.m.linkId)) return no(c);
    const id = await state(c, got.raw, "deliverect.busy", got.m.linkId, { status: got.m.status, delay: got.m.delayMinutes });
    let status;
    try { status = await (id ? applyDeliverectBusy(d.link, got.m) : currentStoreState(d.link, got.m.linkId)); } catch (error) { if (id) await stateMessageFailed(d.link.pool, id, deps.clock.now()); throw error; }
    return status ? c.json({ status }, 200) : no(c);
  });
}
