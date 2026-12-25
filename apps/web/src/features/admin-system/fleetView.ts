// What the list of running instances is worked out from (09 §11a): the instances of each service, which builds are
// running, and the three small histories of one instance. Plain functions; the API already decided fresh and stale.
import type { FleetInstance, FleetSample, FleetService } from "@maple/contracts";

export const SERVICES: readonly FleetService[] = ["api", "mcp", "worker"];

export interface ServiceGroup {
  readonly service: FleetService;
  readonly instances: readonly FleetInstance[];
  /** How many of them still report. */
  readonly reporting: number;
}

/** Always all three services, in the same order: one that is missing is shown as missing. */
export function byService(instances: readonly FleetInstance[]): readonly ServiceGroup[] {
  return SERVICES.map((service) => {
    const mine = instances.filter((i) => i.service === service);
    return { service, instances: mine, reporting: mine.filter((i) => i.status === "FRESH").length };
  });
}

export interface RunningBuild { readonly version: string; readonly instances: number }

/** The builds of the instances that still report, the most common first. More than one: a deploy is half way. */
export function buildsOf(instances: readonly FleetInstance[]): readonly RunningBuild[] {
  const count = new Map<string, number>();
  for (const i of instances) if (i.status === "FRESH") count.set(i.version, (count.get(i.version) ?? 0) + 1);
  return [...count].map(([version, n]) => ({ version, instances: n })).sort((a, b) => b.instances - a.instances || a.version.localeCompare(b.version));
}

/** Requests (the worker: job runs) a minute over one sample, to one decimal. */
export function perMinute(sample: Pick<FleetSample, "requests" | "interval_s">): number {
  return sample.interval_s > 0 ? Math.round((sample.requests * 600) / sample.interval_s) / 10 : 0;
}

export interface Trends { readonly traffic: readonly number[]; readonly cpu: readonly number[]; readonly memory: readonly number[]; readonly errors: number }

/** The hour of one instance, oldest first, and how many of its answers (or job runs) failed in it. */
export function trendsOf(instance: FleetInstance): Trends {
  const h = instance.history;
  return { traffic: h.map(perMinute), cpu: h.map((s) => s.cpu_pct), memory: h.map((s) => s.rss_bytes), errors: h.reduce((n, s) => n + s.errors, 0) };
}

/** The first eight characters: enough to tell instances apart on a screen. */
export const shortId = (instanceId: string): string => instanceId.slice(0, 8);

export const range = (values: readonly number[]): { readonly low: number; readonly high: number; readonly now: number } =>
  ({ low: values.length ? Math.min(...values) : 0, high: values.length ? Math.max(...values) : 0, now: values.at(-1) ?? 0 });
