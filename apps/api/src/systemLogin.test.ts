// A switch that is on while ADMIN_DATABASE_URL is missing: said in the log and by /readyz, never silently off.
import { memoryLogger } from "@maple/observability";
import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { buildApp } from "./http/index.ts";
import { NEEDS_SYSTEM_LOGIN, systemLoginCheck } from "./systemLogin.ts";

function setup(hasSystemLogin: boolean) {
  const state = { on: ["cart.group", "delivery.uber_direct"], broken: false };
  const asked: unknown[] = [];
  const pool = { query: async (_sql: string, args: unknown[]) => { asked.push(args); if (state.broken) throw new Error("down"); return { rows: state.on.map((key) => ({ key })) }; } };
  const logger = memoryLogger("api");
  const check = systemLoginCheck({ pool: pool as never, hasSystemLogin, logger });
  const errors = () => JSON.stringify(logger.lines).split("features.off_without_system_login").length - 1;
  return { state, asked, logger, check, errors, app: buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger, ready: async () => true, notWorking: check }) };
}

describe("features that need the system login", () => {
  it("names the switches in /readyz, which stays ready, and logs an error once per change", async () => {
    const s = setup(false);
    for (let i = 0; i < 3; i++) expect(await (await s.app.request("/readyz")).json()).toEqual({ ok: true, not_working: ["cart.group", "delivery.uber_direct"] });
    expect(s.errors()).toBe(1);
    expect(s.asked[0]).toEqual([[...NEEDS_SYSTEM_LOGIN]]);
    s.state.on = ["cart.group"];
    await s.check();
    expect(s.errors()).toBe(2);
    s.state.on = [];
    expect(await (await s.app.request("/readyz")).json()).toEqual({ ok: true });
    s.state.broken = true;
    expect((await s.app.request("/readyz")).status).toBe(200);
  });
  it("with the login there is nothing to say and nothing is asked", async () => {
    const s = setup(true);
    expect(await s.check()).toEqual([]);
    expect([s.asked.length, s.errors()]).toEqual([0, 0]);
  });
});
