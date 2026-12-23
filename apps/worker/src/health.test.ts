import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { memoryLogger } from "@maple/observability";
import { startHealthServer } from "./health.ts";
import { createScheduler } from "./schedule.ts";

let close: () => void = () => undefined;
afterEach(() => { close(); });

describe("worker health", () => {
  it("is healthy while jobs finish, and names the job that hangs", async () => {
    let now = 0;
    const s = createScheduler([
      { name: "quick", everyMs: 60_000, run: async () => undefined },
      { name: "hangs", everyMs: 60_000, run: () => new Promise(() => undefined) },
    ], memoryLogger(), undefined, () => now);
    const server = startHealthServer({ port: 0, host: "127.0.0.1", version: "abc1234", stuck: () => s.stuck(1_000) });
    close = () => { server.close(); };
    await new Promise((r) => { server.once("listening", r); });
    s.start();
    await new Promise((r) => { setTimeout(r, 20); });
    const get = (path: string) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    expect((await get("/healthz")).status).toBe(200);
    now = 1_001;
    const bad = await get("/healthz");
    expect([bad.status, await bad.json()]).toEqual([503, { ok: false, version: "abc1234", stuck: ["hangs"] }]);
    expect((await get("/")).status).toBe(404);
  });
});
