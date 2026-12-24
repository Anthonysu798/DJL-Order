// The command line of `pnpm eval:agents`.
import { parseArgs } from "node:util";
import { SCENARIOS } from "./scenarios/index.ts";
import type { Scenario } from "./types.ts";

export const HOSTS = ["claude", "chatgpt"] as const;
export type HostName = (typeof HOSTS)[number];
/** Seen from the outside: about 12 model answers a conversation, most of the input read from the cache. */
const USD_PER_CONVERSATION: Record<HostName, number> = { claude: 0.25, chatgpt: 0.6 };

export interface Options {
  readonly hosts: readonly HostName[]; readonly scenarios: readonly Scenario[]; readonly attempts: number;
  readonly maxUsd: number; readonly list: boolean; readonly yes: boolean;
}

const whole = (raw: string, name: string, max: number): number => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`--${name} takes a whole number from 1 to ${max}`);
  return n;
};

export function readOptions(args: readonly string[]): Options {
  const { values: v } = parseArgs({ args: [...args], options: {
    host: { type: "string", multiple: true }, only: { type: "string", multiple: true }, attempts: { type: "string", default: "1" },
    "max-usd": { type: "string", default: "40" }, list: { type: "boolean", default: false }, yes: { type: "boolean", default: false },
  } });
  const hosts = v.host ?? [...HOSTS];
  for (const h of hosts) if (!(HOSTS as readonly string[]).includes(h)) throw new Error(`--host is ${HOSTS.join(" or ")}`);
  const unknown = v.only?.find((id) => !SCENARIOS.some((s) => s.id === id));
  if (unknown) throw new Error(`no conversation called ${unknown}; see --list`);
  return {
    hosts: hosts as HostName[], scenarios: v.only ? SCENARIOS.filter((s) => v.only?.includes(s.id)) : SCENARIOS,
    attempts: whole(v.attempts, "attempts", 10), maxUsd: whole(v["max-usd"], "max-usd", 500), list: v.list, yes: v.yes,
  };
}

export const estimateUsd = (o: Options): number => o.hosts.reduce((sum, h) => sum + USD_PER_CONVERSATION[h] * o.scenarios.length * o.attempts, 0);
