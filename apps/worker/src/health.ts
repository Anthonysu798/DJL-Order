// The worker's health answer (specs/13 §4). It has no public address: only the platform's checks reach it. It turns
// unhealthy when a job hangs, because a worker that sends nothing looks alive in every other way.
import { createServer, type Server } from "node:http";

export const STUCK_AFTER_MS = 10 * 60_000;

export function startHealthServer(o: { readonly port: number; readonly host: string; readonly version: string; readonly stuck: () => readonly string[] }): Server {
  const server = createServer((req, res) => {
    const found = req.method === "GET" && req.url === "/healthz";
    const stuck = found ? o.stuck() : [];
    res.writeHead(!found ? 404 : stuck.length > 0 ? 503 : 200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(!found ? { error: "not_found" } : { ok: stuck.length === 0, version: o.version, ...(stuck.length > 0 ? { stuck } : {}) }));
  });
  return server.listen(o.port, o.host);
}
