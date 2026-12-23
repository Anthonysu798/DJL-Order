// SSE board stream (08 §4.6): GET /v1/merchant/stores/{id}/events, or
// /v1/merchant/events for all of a person's stores. Frames carry ids and types only; the board
// re-reads the snapshot for content. The tail polls the store's timeline every 2 s (pilot scale; LISTEN/NOTIFY
// later), resumes from Last-Event-ID, sends a heartbeat every 15 s and closes after 60 s so clients reconnect and are
// re-authenticated (a removed member stops receiving events within a minute). At most 3 streams per user and 20 per
// store per API instance (security review M1); above that, 429.
import type { OpenAPIHono } from "@hono/zod-openapi";
import { AppError } from "@maple/contracts";
import { storeEventsSince, tabletStore } from "@maple/core";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { createStreamSlots } from "../http/streamSlots.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;

const LIVE = "no-cache, no-transform";
export const SSE_POLL_MS = 2_000;
export const SSE_HEARTBEAT_MS = 15_000;
export const SSE_MAX_MS = 60_000;
export const SSE_LIMITS = { perUser: 3, perStore: 20 } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function stillSignedIn(c: Context<{ Variables: ApiVariables }>, services: ApiServices): Promise<boolean> {
  const session = c.get("session");
  return session?.kind !== "DEVICE" || (await tabletStore(services.pool, c.get("merchant"), session.deviceId)) !== null;
}

export function storeEventsRoute(app: App, services: ApiServices): void {
  const slots = createStreamSlots(SSE_LIMITS);
  const open = async (c: Context<{ Variables: ApiVariables }>, storeId: string | null) => {
    const actor = c.get("merchant").actor;
    let last = c.req.header("last-event-id") ?? c.req.query("after") ?? "0";
    await storeEventsSince(services, actor, storeId, last); // 404 / role check before the stream opens
    const release = slots.acquire(actor.userId, storeId ?? `all:${actor.userId}`);
    if (!release) throw new AppError("RATE_LIMITED", "Too many live connections. Close another board tab and retry.");
    const res = streamSSE(c, async (stream) => {
      stream.onAbort(release);
      await stream.writeSSE({ retry: 1000, event: "ready", data: "{}" });
      const started = Date.now();
      let beat = Date.now();
      while (!stream.aborted && Date.now() - started < SSE_MAX_MS) {
        const events = await storeEventsSince(services, actor, storeId, last);
        for (const e of events) {
          await stream.writeSSE({ id: e.id, event: e.type, data: JSON.stringify(e) });
          last = e.id;
        }
        if (Date.now() - beat >= SSE_HEARTBEAT_MS) {
          if (!(await stillSignedIn(c, services))) break; // a tablet taken away stops within 15 s (08 §7a)
          await stream.writeSSE({ event: "heartbeat", data: JSON.stringify({ at: new Date().toISOString() }) });
          beat = Date.now();
        }
        await stream.sleep(SSE_POLL_MS);
      }
      release();
    }, async (_err, stream) => {
      release();
      await stream.writeSSE({ event: "error", data: "{}" });
    });
    // Without no-transform the web server gzips the stream and holds every frame back until it closes, so new orders
    // only showed up on the 30 s poll. X-Accel-Buffering does the same for nginx-style proxies.
    // Set on both: Hono keeps the context's own copy (streamSSE's "no-cache") over the response's.
    c.header("Cache-Control", LIVE);
    res.headers.set("Cache-Control", LIVE);
    res.headers.set("X-Accel-Buffering", "no");
    return res;
  };
  app.get("/v1/merchant/events", (c) => open(c, null)); // every store this person works at (MRC-018)
  app.get("/v1/merchant/stores/:id/events", (c) => {
    const storeId = c.req.param("id");
    if (!UUID.test(storeId)) throw new AppError("NOT_FOUND", "Store not found");
    return open(c, storeId);
  });
}
