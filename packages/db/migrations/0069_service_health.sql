-- 0069 · service_health: hand-written, forward-only. 09 §11a: the console's System page lists every running process.
--
-- One row per sample. Each process (api, mcp, worker) writes one about once a minute: which build it runs, how busy its
-- processor is, how much memory and disk it uses, and how many requests (the worker: job runs) it answered since its last
-- sample. Numbers about machines only: no address of a caller, no path, no id of a person, an order or a store.
--
-- Who may do what:
--   * api and mcp (app_rw) may add a row and nothing else: no read, no change, no delete.
--   * the worker and the audited admin services (app_system) read the rows; the worker deletes those older than a day.
--   * nobody sets `sampled_at`: the INSERT privilege leaves that column out, so the database's own clock stamps every
--     row and a process with a wrong clock can neither look fresh for ever nor escape the sweep (the lesson of 0020).
--   * a row is never changed (no UPDATE privilege for anyone).

CREATE TABLE service_health (
  instance_id          uuid NOT NULL,                              -- random at every process start; names no machine and no person
  sampled_at           timestamptz NOT NULL DEFAULT clock_timestamp(),
  service              text NOT NULL CHECK (service IN ('api', 'mcp', 'worker')),
  version              text NOT NULL CHECK (version ~ '^[0-9a-f]{7,40}$'),   -- the commit, as GIT_SHA gives it
  started_at           timestamptz NOT NULL,
  interval_s           int NOT NULL CHECK (interval_s BETWEEN 1 AND 3600),   -- how long the counts below cover
  -- The upper bounds also keep NaN and Infinity out: both compare above every number.
  cpu_pct              real NOT NULL CHECK (cpu_pct >= 0 AND cpu_pct <= 102400),   -- this process; 100 is one whole core
  load_1m              real NOT NULL CHECK (load_1m >= 0 AND load_1m <= 100000),
  cores                int NOT NULL CHECK (cores BETWEEN 1 AND 4096),
  rss_bytes            bigint NOT NULL CHECK (rss_bytes >= 0),
  heap_used_bytes      bigint NOT NULL CHECK (heap_used_bytes >= 0),
  heap_limit_bytes     bigint NOT NULL CHECK (heap_limit_bytes >= 0),
  machine_total_bytes  bigint NOT NULL CHECK (machine_total_bytes >= 0),
  machine_free_bytes   bigint NOT NULL CHECK (machine_free_bytes >= 0),
  loop_p99_ms          real NOT NULL CHECK (loop_p99_ms >= 0 AND loop_p99_ms <= 3600000),
  disk_total_bytes     bigint CHECK (disk_total_bytes >= 0),      -- the volume the process runs from; empty where the platform does not say
  disk_free_bytes      bigint CHECK (disk_free_bytes >= 0),
  requests             int NOT NULL CHECK (requests >= 0),         -- api, mcp: answers sent; worker: job runs
  errors               int NOT NULL CHECK (errors >= 0),           -- api, mcp: 5xx answers; worker: runs that threw
  slow                 int NOT NULL CHECK (slow >= 0),             -- took a second or longer
  PRIMARY KEY (instance_id, sampled_at),
  CHECK ((disk_total_bytes IS NULL) = (disk_free_bytes IS NULL)),
  CHECK (errors <= requests AND slow <= requests)
);
-- The page reads the last hour and the sweep deletes what is older than a day: both walk this index.
CREATE INDEX service_health_sampled_at ON service_health (sampled_at);

ALTER TABLE service_health ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON service_health TO app_system USING (true) WITH CHECK (true);
CREATE POLICY report_only ON service_health FOR INSERT TO app_rw WITH CHECK (service IN ('api', 'mcp')); -- never as the worker, which has its own login

REVOKE ALL ON service_health FROM PUBLIC, app_rw, app_system, app_catalog_ro;
GRANT INSERT (instance_id, service, version, started_at, interval_s, cpu_pct, load_1m, cores, rss_bytes, heap_used_bytes, heap_limit_bytes,
              machine_total_bytes, machine_free_bytes, loop_p99_ms, disk_total_bytes, disk_free_bytes, requests, errors, slow)
  ON service_health TO app_rw, app_system;
GRANT SELECT, DELETE ON service_health TO app_system;
