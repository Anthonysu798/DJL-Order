// Every running process, for the console's System page (09 §11a): each instance that wrote a sample in the last hour
// (service_health, 0069), whether it still reports, the build it runs, and its hour of history. OPS and ADMIN; any other
// role is told the page is not there. Reads figures about machines, never a row of anyone's data.
import { AppError, type FleetHealth, type FleetInstance, type FleetSample, type FleetService } from "@maple/contracts";
import type { AdminActor, AdminDeps, PlatformRole } from "./adminAccess.ts";

/** Two samples missed and a little slack: a process writes one a minute. */
export const FLEET_STALE_AFTER_S = 150;
const WINDOW_MINUTES = 60;
const MAX_ROWS = 6_000;
/** Per service (three make the contract's 60), so an API that restarts over and over cannot push the worker off the list. */
const MAX_PER_SERVICE = 20;
const MAX_POINTS = 120;
const SEES_FLEET: readonly PlatformRole[] = ["OPS", "ADMIN"];
const ORDER: readonly FleetService[] = ["api", "mcp", "worker"];

export interface FleetRow {
  readonly instance_id: string; readonly service: FleetService; readonly version: string; readonly started_at: Date; readonly sampled_at: Date;
  readonly interval_s: number; readonly cpu_pct: number; readonly load_1m: number; readonly cores: number;
  readonly rss: number; readonly heap_used: number; readonly heap_limit: number; readonly machine_total: number; readonly machine_free: number;
  readonly loop_p99_ms: number; readonly disk_total: number | null; readonly disk_free: number | null;
  readonly requests: number; readonly errors: number; readonly slow: number;
}

const tenth = (v: number): number => Math.round(v * 10) / 10;
const point = (r: FleetRow): FleetSample => ({ at: r.sampled_at.toISOString(), interval_s: r.interval_s, cpu_pct: tenth(r.cpu_pct), rss_bytes: r.rss, requests: r.requests, errors: r.errors, slow: r.slow });

function instanceFrom(rows: readonly FleetRow[], asOf: Date): FleetInstance | null {
  const last = rows[0]; // newest first
  if (!last) return null;
  const age = Math.max(0, Math.floor((asOf.getTime() - last.sampled_at.getTime()) / 1_000));
  return {
    instance_id: last.instance_id, service: last.service, version: last.version, started_at: last.started_at.toISOString(),
    last_sample_at: last.sampled_at.toISOString(), age_s: age, status: age > FLEET_STALE_AFTER_S ? "STALE" : "FRESH",
    cpu: { process_pct: tenth(last.cpu_pct), load_1m: Math.round(last.load_1m * 100) / 100, cores: last.cores },
    memory: { rss_bytes: last.rss, heap_used_bytes: last.heap_used, heap_limit_bytes: last.heap_limit, machine_total_bytes: last.machine_total, machine_free_bytes: last.machine_free },
    event_loop: { p99_ms: Math.round(last.loop_p99_ms * 100) / 100 },
    disk: last.disk_total !== null && last.disk_free !== null ? { total_bytes: last.disk_total, free_bytes: last.disk_free } : null,
    history: rows.slice(0, MAX_POINTS).map(point).reverse(),
  };
}

/** Rows newest first, as the query returns them. By service; the ones still reporting first, then the newest start. */
export function fleetFrom(rows: readonly FleetRow[], asOf: Date): FleetHealth {
  const by = new Map<string, FleetRow[]>();
  for (const r of rows) by.set(r.instance_id, [...(by.get(r.instance_id) ?? []), r]);
  const instances = [...by.values()].map((mine) => instanceFrom(mine, asOf)).filter((i) => i !== null);
  instances.sort((a, b) => Number(a.status === "STALE") - Number(b.status === "STALE")
    || b.started_at.localeCompare(a.started_at) || a.instance_id.localeCompare(b.instance_id));
  const listed = ORDER.flatMap((service) => instances.filter((i) => i.service === service).slice(0, MAX_PER_SERVICE));
  return { as_of: asOf.toISOString(), stale_after_s: FLEET_STALE_AFTER_S, instances: listed };
}

export async function readFleetHealth(deps: AdminDeps, actor: AdminActor): Promise<FleetHealth> {
  // Not ROLE_NOT_ALLOWED: a role that may not see this page gets the answer of a path that does not exist.
  if (!SEES_FLEET.includes(actor.role)) throw new AppError("NOT_FOUND", "Not found");
  // The database's clock stamped the samples (0069), so it also says how old they are.
  const clock = await deps.pool.query<{ as_of: Date }>("SELECT clock_timestamp() AS as_of");
  const asOf = clock.rows[0]?.as_of ?? deps.clock.now();
  const { rows } = await deps.pool.query<FleetRow>(
    `SELECT instance_id, service, version, started_at, sampled_at, interval_s, cpu_pct::float8 AS cpu_pct, load_1m::float8 AS load_1m, cores,
       rss_bytes::float8 AS rss, heap_used_bytes::float8 AS heap_used, heap_limit_bytes::float8 AS heap_limit, machine_total_bytes::float8 AS machine_total,
       machine_free_bytes::float8 AS machine_free, loop_p99_ms::float8 AS loop_p99_ms, disk_total_bytes::float8 AS disk_total, disk_free_bytes::float8 AS disk_free,
       requests, errors, slow
     FROM service_health WHERE sampled_at > $1::timestamptz - make_interval(mins => $2)
     ORDER BY sampled_at DESC LIMIT $3`, [asOf, WINDOW_MINUTES, MAX_ROWS]);
  return fleetFrom(rows, asOf);
}
