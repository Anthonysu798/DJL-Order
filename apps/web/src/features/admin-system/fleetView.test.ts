import type { FleetInstance, FleetSample } from "@maple/contracts";
import { describe, expect, it } from "vitest";
import { buildsOf, byService, perMinute, range, shortId, trendsOf } from "./fleetView.ts";

const sample = (over: Partial<FleetSample> = {}): FleetSample => ({ at: "2026-12-24T12:00:00.000Z", interval_s: 60, cpu_pct: 4, rss_bytes: 100, requests: 30, errors: 0, slow: 0, ...over });
const instance = (over: Partial<FleetInstance> = {}): FleetInstance => ({
  instance_id: "0190a1b2-c3d4-7000-8000-000000000001", service: "api", version: "abc1234", started_at: "2026-12-24T09:00:00.000Z", last_sample_at: "2026-12-24T12:00:00.000Z", age_s: 20, status: "FRESH",
  cpu: { process_pct: 4, load_1m: 1, cores: 4 }, memory: { rss_bytes: 100, heap_used_bytes: 50, heap_limit_bytes: 200, machine_total_bytes: 1000, machine_free_bytes: 500 },
  event_loop: { p99_ms: 21 }, disk: null, history: [sample()], ...over,
});

describe("the list of running instances (09 §11a)", () => {
  it("always shows the three services, so one that is missing reads as missing", () => {
    const groups = byService([instance({ service: "worker" }), instance({ service: "api", status: "STALE" }), instance({ service: "api" })]);
    expect(groups.map((g) => [g.service, g.instances.length, g.reporting])).toEqual([["api", 2, 1], ["mcp", 0, 0], ["worker", 1, 1]]);
    expect(byService([]).map((g) => g.instances.length)).toEqual([0, 0, 0]);
  });

  it("names every build that still reports, the most common first, and leaves out instances that went silent", () => {
    const fleet = [instance({ version: "abc1234" }), instance({ version: "def5678", service: "worker" }), instance({ version: "def5678", service: "mcp" }), instance({ version: "0000001", status: "STALE" })];
    expect(buildsOf(fleet)).toEqual([{ version: "def5678", instances: 2 }, { version: "abc1234", instances: 1 }]);
    expect(buildsOf([instance(), instance()])).toEqual([{ version: "abc1234", instances: 2 }]);
    expect(buildsOf([instance({ status: "STALE" })])).toEqual([]);
  });

  it("turns the count of a sample into a rate a minute, whatever the sample covers", () => {
    expect(perMinute({ requests: 30, interval_s: 60 })).toBe(30);
    expect(perMinute({ requests: 30, interval_s: 30 })).toBe(60);
    expect(perMinute({ requests: 1, interval_s: 90 })).toBe(0.7);
    expect(perMinute({ requests: 5, interval_s: 0 })).toBe(0);
  });

  it("gives the hour of an instance oldest first, with its failures added up", () => {
    const t = trendsOf(instance({ history: [sample({ requests: 10, cpu_pct: 2, rss_bytes: 90, errors: 1 }), sample({ requests: 40, cpu_pct: 9, rss_bytes: 120, errors: 2 })] }));
    expect(t).toEqual({ traffic: [10, 40], cpu: [2, 9], memory: [90, 120], errors: 3 });
    expect(range(t.cpu)).toEqual({ low: 2, high: 9, now: 9 });
    expect(range([])).toEqual({ low: 0, high: 0, now: 0 });
  });

  it("shortens an instance id to what fits a row", () => {
    expect(shortId("0190a1b2-c3d4-7000-8000-000000000001")).toBe("0190a1b2");
  });
});
