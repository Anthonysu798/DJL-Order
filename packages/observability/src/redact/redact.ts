// Deep, defensive redaction for anything that leaves the process as telemetry (logs, spans, Sentry events).
import { normalizeKey, SENSITIVE_KEYS, VALUE_PATTERNS } from "./patterns.ts";

const MAX_DEPTH = 8;
const MAX_ARRAY = 50;
const MAX_STRING = 2_000;
const MAX_KEYS = 100;
export const REDACTED = "[REDACTED]";

export function scrubString(input: string): string {
  let out = input.length > MAX_STRING ? `${input.slice(0, MAX_STRING)}…[truncated]` : input;
  for (const p of VALUE_PATTERNS) {
    out = typeof p.replace === "string" ? out.replace(p.re, p.replace) : out.replace(p.re, p.replace);
  }
  return out;
}

export function redact(value: unknown): unknown {
  return walk(value, 0, new WeakSet());
}

function walk(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  switch (typeof value) {
    case "string": return scrubString(value);
    case "number": case "boolean": return value;
    case "bigint": return value.toString();
    case "function": case "symbol": return `[${typeof value}]`;
  }
  const obj = value as object;
  if (seen.has(obj)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[MaxDepth]";
  seen.add(obj);
  if (obj instanceof Date) return Number.isNaN(obj.getTime()) ? "[InvalidDate]" : obj.toISOString();
  if (obj instanceof Uint8Array) return `[Binary ${obj.byteLength} bytes]`;
  if (obj instanceof Error) return walkError(obj, depth, seen);
  if (Array.isArray(obj)) {
    const items = obj.slice(0, MAX_ARRAY).map((v) => walk(v, depth + 1, seen));
    return obj.length > MAX_ARRAY ? [...items, `…${obj.length - MAX_ARRAY} more`] : items;
  }
  if (obj instanceof Map) return walk(Object.fromEntries(obj), depth, seen);
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (++n > MAX_KEYS) { out["…"] = "more keys omitted"; break; }
    out[k] = SENSITIVE_KEYS.has(normalizeKey(k)) ? (v === null || v === undefined ? v : REDACTED) : walk(v, depth + 1, seen);
  }
  return out;
}

/** Postgres puts whole rows into these ("Failing row contains (…)"), names and notes included. Table, column and constraint say enough. */
const ROW_VALUES = new Set(["detail", "where", "hint", "internalQuery", "query", "parameters"]);

function walkError(err: Error, depth: number, seen: WeakSet<object>): Record<string, unknown> {
  const extra = walk(Object.fromEntries(Object.entries(err).filter(([k]) => !ROW_VALUES.has(k))), depth + 1, seen) as Record<string, unknown>;
  return {
    ...extra,
    name: err.name,
    message: scrubString(err.message),
    ...(err.stack ? { stack: scrubString(err.stack) } : {}),
    ...(err.cause !== undefined ? { cause: walk(err.cause, depth + 1, seen) } : {}),
  };
}
