import { describe, expect, it } from "vitest";
import { FLEET_STALE_AFTER_S, fleetFrom, type FleetRow } from "./fleetHealth.ts";

const NOW = new Date("2026-12-24T12:00:00.000Z");
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1_000);
const A = "0190a1b2-0000-7000-8000-00000000000a";
const B = "0190a1b2-0000-7000-8000-00000000000b";
const W = "0190a1b2-0000-7000-8000-00000000000c";

const row = (instance_id: string, secondsAgo: number, over: Partial<FleetRow> = {}): FleetRow => ({
  instance_id, service: "api", version: "abc1234", started_at: ago(7_200), sampled_at: ago(secondsAgo), interval_s: 60, cpu_pct: 3.26, load_1m: 1.234, cores: 4,
  rss: 200, heap_used: 50, heap_limit: 400, machine_total: 8_000, machine_free: 3_000, loop_p99_ms: 21.456, disk_total: 1_000, disk_free: 400, requests: 30, errors: 1, slow: 2, ...over,
});
// The query hands rows over newest first.
const newestFirst = (rows: FleetRow[]) => [...rows].sort((a, b) => b.sampled_at.getTime() - a.sampled_at.getTime());

describe("fleet health (09 §11a)", () => {
  it("makes one instance of its samples: the newest gives the figures, the hour runs oldest first", () => {
    const fleet = fleetFrom(newestFirst([row(A, 20, { cpu_pct: 9.94, rss: 300 }), row(A, 80), row(A, 140)]), NOW);
    expect(fleet.as_of).toBe("2026-12-24T12:00:00.000Z");
    expect(fleet.stale_after_s).toBe(FLEET_STALE_AFTER_S);
    expect(fleet.instances).toHaveLength(1);
    const [i] = fleet.instances;
    expect(i).toMatchObject({ instance_id: A, service: "api", version: "abc1234", age_s: 20, status: "FRESH", last_sample_at: ago(20).toISOString(), started_at: ago(7_200).toISOString(),
      cpu: { process_pct: 9.9, load_1m: 1.23, cores: 4 }, memory: { rss_bytes: 300 }, event_loop: { p99_ms: 21.46 }, disk: { total_bytes: 1_000, free_bytes: 400 } });
    expect(i?.history.map((p) => p.at)).toEqual([ago(140), ago(80), ago(20)].map((d) => d.toISOString()));
    expect(i?.history.at(-1)).toEqual({ at: ago(20).toISOString(), interval_s: 60, cpu_pct: 9.9, rss_bytes: 300, requests: 30, errors: 1, slow: 2 });
  });

  it("is stale past the limit and fresh at it", () => {
    const status = (seconds: number) => fleetFrom([row(A, seconds)], NOW).instances[0]?.status;
    expect(status(FLEET_STALE_AFTER_S)).toBe("FRESH");
    expect(status(FLEET_STALE_AFTER_S + 1)).toBe("STALE");
    expect(fleetFrom([row(A, -5)], NOW).instances[0]?.age_s).toBe(0); // a sample stamped a moment after the clock was read
  });

  it("orders by service, then the ones still reporting, then the newest start", () => {
    const fleet = fleetFrom(newestFirst([
      row(W, 10, { service: "worker" }), row(B, 900), row(A, 30, { started_at: ago(600) }), row("0190a1b2-0000-7000-8000-00000000000d", 40, { started_at: ago(60), version: "def5678" }),
      row("0190a1b2-0000-7000-8000-00000000000e", 15, { service: "mcp" }),
    ]), NOW);
    expect(fleet.instances.map((i) => [i.service, i.status, i.instance_id.slice(-1)])).toEqual([["api", "FRESH", "d"], ["api", "FRESH", "a"], ["api", "STALE", "b"], ["mcp", "FRESH", "e"], ["worker", "FRESH", "c"]]);
  });

  it("an api that restarts over and over does not push the other services off the list", () => {
    const starts = Array.from({ length: 90 }, (_, i) => row(`0190a1b2-0000-7000-8000-0000000001${String(i).padStart(2, "0")}`, 30 + i * 30, { started_at: ago(40 + i * 30) }));
    const { instances } = fleetFrom(newestFirst([...starts, row(W, 3_000, { service: "worker" })]), NOW);
    expect(instances.filter((i) => i.service === "api")).toHaveLength(20);
    expect(instances[0]?.age_s).toBe(30); // the newest are the ones kept
    expect(instances.at(-1)).toMatchObject({ service: "worker", status: "STALE" });
  });

  it("an instance without a disk figure has none, and no rows make an empty list", () => {
    expect(fleetFrom([row(A, 5, { disk_total: null, disk_free: null })], NOW).instances[0]?.disk).toBeNull();
    expect(fleetFrom([], NOW)).toEqual({ as_of: NOW.toISOString(), stale_after_s: FLEET_STALE_AFTER_S, instances: [] });
  });
});
