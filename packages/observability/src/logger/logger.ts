// Structured JSON logger. Every field and message passes through `redact` — there is no unredacted path.
import { redact, scrubString } from "../redact/index.ts";

export type LogLevel = "debug" | "info" | "warn" | "error";
const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export type LogFields = Record<string, unknown>;
export type LogSink = (line: string) => void;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  /** A logger that adds `bindings` (e.g. request_id, store_id) to every line. */
  child(bindings: LogFields): Logger;
}

export interface LoggerOptions {
  readonly level?: LogLevel;
  readonly service: string;
  readonly sink?: LogSink;
  readonly now?: () => Date;
  readonly bindings?: LogFields;
}

export const stdoutSink: LogSink = (line) => { process.stdout.write(`${line}\n`); };

export function createLogger(opts: LoggerOptions): Logger {
  const min = ORDER[opts.level ?? "info"];
  const sink = opts.sink ?? stdoutSink;
  const now = opts.now ?? (() => new Date());
  const base = opts.bindings ?? {};

  const write = (level: LogLevel, msg: string, fields: LogFields = {}): void => {
    if (ORDER[level] < min) return;
    const safe = redact({ ...base, ...fields }) as LogFields;
    // Reserved keys come last so a field can never spoof the level or timestamp.
    sink(JSON.stringify({ ...safe, ts: now().toISOString(), level, service: opts.service, msg: scrubString(msg) }));
  };

  return {
    debug: (m, f) => write("debug", m, f),
    info: (m, f) => write("info", m, f),
    warn: (m, f) => write("warn", m, f),
    error: (m, f) => write("error", m, f),
    child: (bindings) => createLogger({ ...opts, bindings: { ...base, ...bindings } }),
  };
}

/** A logger that records lines in memory; for tests. */
export function memoryLogger(service = "test"): Logger & { readonly lines: LogFields[] } {
  const lines: LogFields[] = [];
  const logger = createLogger({ service, level: "debug", sink: (l) => lines.push(JSON.parse(l) as LogFields), now: () => new Date("2026-12-21T18:00:00Z") });
  return Object.assign(logger, { lines });
}
