// Sends the log's error lines to an error-tracking service that speaks Sentry's protocol (13 §6.1), without its library: one line in,
// one small request out. The line went through `redact` before it got here, so nothing leaves that the log itself may not hold.
// Protocol: develop.sentry.dev/sdk/foundations/transport/envelopes and /authentication (read 2026-12-28).
import { randomUUID } from "node:crypto";
import type { LogSink } from "../logger/index.ts";

export interface ErrorReportOptions {
  readonly dsn: string;
  readonly environment: string;
  readonly release: string;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
}

const PER_MINUTE = 30;
const SAME_AGAIN_MS = 60_000;

interface Target { readonly url: string; readonly key: string }

/** `https://<key>@<host>/<project>`: anything else is a wrong setting and stops the start. */
export function parseDsn(dsn: string): Target {
  const u = URL.canParse(dsn) ? new URL(dsn) : null;
  const project = u?.pathname.match(/^(.*)\/(\d+)$/);
  if (!u || u.protocol !== "https:" || !/^[0-9a-f]{16,64}$/i.test(u.username) || !project) throw new Error("SENTRY_DSN must look like https://<key>@<host>/<project number>");
  return { url: `${u.origin}${project[1] ?? ""}/api/${project[2] ?? ""}/envelope/`, key: u.username };
}

/** A sink for error lines. The same message goes once a minute and at most 30 a minute in all: a storm of errors must not become a storm of
 *  requests. It never throws and nobody waits for it. */
export function errorReports(o: ErrorReportOptions): LogSink {
  const target = parseDsn(o.dsn);
  const send = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  const last = new Map<string, number>();
  let window = { start: 0, sent: 0 };

  return (line) => {
    const entry = JSON.parse(line) as Record<string, unknown>;
    if (entry["level"] !== "error") return;
    const message = String(entry["msg"]);
    const at = now();
    if (at - window.start >= 60_000) { window = { start: at, sent: 0 }; last.clear(); }
    if (window.sent >= PER_MINUTE || at - (last.get(message) ?? -SAME_AGAIN_MS) < SAME_AGAIN_MS) return;
    window.sent++;
    last.set(message, at);
    const { ts, level, service, ...extra } = entry;
    delete extra["msg"];
    const id = randomUUID().replaceAll("-", "");
    const event = {
      event_id: id, timestamp: ts, level, platform: "node", logger: service, environment: o.environment, release: o.release, server_name: service,
      message: { formatted: message }, fingerprint: [String(service), message], tags: { service }, extra,
    };
    void send(target.url, {
      method: "POST", signal: AbortSignal.timeout(5_000),
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=djl-order/1.0, sentry_key=${target.key}` },
      body: `${JSON.stringify({ event_id: id, sent_at: new Date(at).toISOString() })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}\n`,
    }).catch(() => undefined); // the line is in the log all the same
  };
}

/** The usual log, and error lines to the service as well when one is set. */
export function reportingSink(usual: LogSink, options: Omit<ErrorReportOptions, "dsn"> & { readonly dsn: string | null | undefined }): LogSink {
  if (!options.dsn) return usual;
  const report = errorReports({ ...options, dsn: options.dsn });
  return (line) => { usual(line); report(line); };
}
