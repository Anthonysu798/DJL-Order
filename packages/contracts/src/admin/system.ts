// System health (specs/09 §11a): how this API process, its machine and its database are doing, and the list of every
// running process (fleet.ts). Numbers about machines only: no customer, no order, no address of a caller.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";
import { FleetHealth } from "./fleet.ts";

const n = z.number().int().min(0);
const ms = z.number().min(0);
/** One minute of requests answered by this process. `slow` took a second or longer. */
export const TrafficMinute = z.strictObject({ at: IsoInstant, requests: n, errors: n, slow: n });
export type TrafficMinute = z.infer<typeof TrafficMinute>;

export const SystemHealth = z.strictObject({
  server_time: IsoInstant,
  build: z.strictObject({ version: z.string().max(40), started_at: IsoInstant, uptime_s: n, runtime: z.string().max(40) }),
  /** `process_pct` is this process over the last few seconds: 100 is one whole core. */
  cpu: z.strictObject({ process_pct: z.number().min(0), load_1m: z.number().min(0), cores: n }),
  memory: z.strictObject({ rss_bytes: n, heap_used_bytes: n, heap_limit_bytes: n, machine_total_bytes: n, machine_free_bytes: n }),
  /** How late timers fire: a busy process answers late. */
  event_loop: z.strictObject({ p50_ms: ms, p99_ms: ms }),
  /** The volume this process runs from; null where the platform does not say. */
  disk: z.strictObject({ total_bytes: n, free_bytes: n }).nullable(),
  database: z.strictObject({ size_bytes: n, connections: n, max_connections: n }),
  /** Work that waits to be sent to a provider (01 §7). */
  outbox: z.strictObject({ pending: n, oldest_pending_s: n.nullable() }),
  /** The last hour, oldest first. Empty minutes are left out. */
  traffic: z.array(TrafficMinute).max(60),
  /** The instance that answered, as it appears in `fleet`; null when this process writes no samples. */
  instance_id: z.uuid().nullable(),
  /** Every process that reported in the last hour, read from the database (0071). The fields above are this instance's own. */
  fleet: FleetHealth,
});
export type SystemHealth = z.infer<typeof SystemHealth>;
/** What the database part of the answer holds (read in core); the rest is measured in the API process. */
export type DatabaseHealth = Pick<SystemHealth, "database" | "outbox">;

/** The commit the API was built from. A console page that loaded with another one offers to reload. */
export const BuildInfo = z.strictObject({ version: z.string().max(40) });
export type BuildInfo = z.infer<typeof BuildInfo>;
