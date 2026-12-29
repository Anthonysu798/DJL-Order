import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.ts";
import { buildApp } from "./app.ts";
import { stubServices } from "./testHarness.ts";

describe("answers counted for the console's list of running instances (09 §11a)", () => {
  it("tells the status and the time of every answer, and leaves the health probes out", async () => {
    const seen: [number, number][] = [];
    const app = buildApp({
      config: loadConfig({ MAPLE_ENV: "local" }), bearer: () => async () => undefined, services: stubServices(), webOrigin: "http://localhost:3000", ready: async () => true,
      onAnswer: (status, ms) => { seen.push([status, ms]); },
    });
    const get = (path: string) => app.fetch(new Request(`http://localhost:4100${path}`, { headers: { host: "localhost:4100" } }));
    expect((await get("/healthz")).status).toBe(200);
    expect((await get("/readyz")).status).toBe(200);
    expect(seen).toEqual([]);
    expect((await get("/.well-known/oauth-protected-resource/mcp")).status).toBe(200);
    expect((await get("/nothing-here")).status).toBe(404);
    expect(seen.map(([status]) => status)).toEqual([200, 404]);
    expect(seen.every(([, ms]) => Number.isFinite(ms) && ms >= 0)).toBe(true);
  });

  it("counts a refused body as the refusal it got, not as a server error", async () => {
    const seen: number[] = [];
    const app = buildApp({
      config: loadConfig({ MAPLE_ENV: "local" }), bearer: () => async () => undefined, services: stubServices(), webOrigin: "http://localhost:3000", ready: async () => true,
      onAnswer: (status) => { seen.push(status); },
    });
    const res = await app.fetch(new Request("http://localhost:4100/mcp", { method: "POST", headers: { host: "localhost:4100", "content-type": "application/json" }, body: "not json" }));
    expect(res.status).toBe(400);
    expect(seen).toEqual([400]);
  });

  it("an app built without a counter answers as before", async () => {
    const app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), bearer: () => async () => undefined, services: stubServices(), webOrigin: "http://localhost:3000", ready: async () => true });
    expect((await app.fetch(new Request("http://localhost:4100/nothing-here", { headers: { host: "localhost:4100" } }))).status).toBe(404);
  });
});
