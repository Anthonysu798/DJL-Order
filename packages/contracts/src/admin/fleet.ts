// Every running process, as the console's System page lists them (specs/09 §11a). Each process writes one sample about
// once a minute (service_health, 0071); this is the last hour of them, by instance. Numbers about machines only.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

const n = z.number().int().min(0);
const amount = z.number().min(0);

export const FleetService = z.enum(["api", "mcp", "worker"]);
export type FleetService = z.infer<typeof FleetService>;

/** One sample. The counts cover the `interval_s` seconds before `at`: requests answered, or job runs for the worker. */
export const FleetSample = z.strictObject({ at: IsoInstant, interval_s: n, cpu_pct: amount, rss_bytes: n, requests: n, errors: n, slow: n });
export type FleetSample = z.infer<typeof FleetSample>;

/** FRESH: its last sample is recent. STALE: it has stopped reporting (stopped, replaced by a deploy, or stuck). */
export const FleetStatus = z.enum(["FRESH", "STALE"]);
export type FleetStatus = z.infer<typeof FleetStatus>;

export const FleetInstance = z.strictObject({
  /** Random at every process start: it names no machine. */
  instance_id: z.uuid(),
  service: FleetService,
  /** The commit this instance runs. Two values among FRESH instances mean a deploy is half way. */
  version: z.string().max(40),
  started_at: IsoInstant,
  last_sample_at: IsoInstant,
  /** Age of the last sample on the database's clock, which also stamped it. */
  age_s: n,
  status: FleetStatus,
  /** `process_pct`: 100 is one whole core. */
  cpu: z.strictObject({ process_pct: amount, load_1m: amount, cores: n }),
  memory: z.strictObject({ rss_bytes: n, heap_used_bytes: n, heap_limit_bytes: n, machine_total_bytes: n, machine_free_bytes: n }),
  event_loop: z.strictObject({ p99_ms: amount }),
  disk: z.strictObject({ total_bytes: n, free_bytes: n }).nullable(),
  /** The last hour, oldest first. */
  history: z.array(FleetSample).max(120),
});
export type FleetInstance = z.infer<typeof FleetInstance>;

export const FleetHealth = z.strictObject({
  /** The database's clock when the list was read. */
  as_of: IsoInstant,
  /** An instance whose last sample is older than this is STALE. */
  stale_after_s: n,
  /** Every instance that wrote a sample in the last hour: by service, the ones still reporting first. */
  instances: z.array(FleetInstance).max(60),
});
export type FleetHealth = z.infer<typeof FleetHealth>;
