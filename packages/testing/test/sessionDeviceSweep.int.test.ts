// 0066, SEC-013: a session that runs out without a sign-out still forgets its browser name and address (worker sweep).
import { afterAll, beforeAll, expect, it } from "vitest";
import { forgetExpiredSessionDevices } from "@maple/core";
import { openConsole, STAFF, type Console } from "./adminConsole.fixture.ts";

let k: Console;
beforeAll(async () => { k = await openConsole(); }, 60_000);
afterAll(async () => { await k.dispose(); });

it("SEC-013: an expired session's device record is cleared; a session still open keeps its own", async () => {
  const old = await k.plant(STAFF.ops.id, "ADMIN", { agoMs: 3 * 3_600_000, ttlMs: -60_000, ua: "Old laptop", ip: "203.0.113.20" });
  const open = await k.plant(STAFF.ops.id, "ADMIN", { ua: "Desk", ip: "203.0.113.21" });
  const record = async (id: string) => (await k.db.owner.query<{ user_agent: string | null; ip: string | null }>(
    "SELECT user_agent, host(created_ip) AS ip FROM web_sessions WHERE id = $1", [id])).rows[0];
  expect(await record(old.id)).toEqual({ user_agent: "Old laptop", ip: "203.0.113.20" });

  const deps = { pool: k.db.poolAs("app_system"), clock: k.clock };
  expect(await forgetExpiredSessionDevices(deps)).toBe(1);
  expect(await record(old.id)).toEqual({ user_agent: null, ip: null });
  expect(await record(open.id)).toEqual({ user_agent: "Desk", ip: "203.0.113.21" });
  expect(await forgetExpiredSessionDevices(deps)).toBe(0); // nothing left to clear
});
