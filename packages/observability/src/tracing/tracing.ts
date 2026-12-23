// Spans via the OpenTelemetry API only. The SDK/exporter (and Sentry) are installed by each process entry point
// when OTEL_EXPORTER_OTLP_ENDPOINT / SENTRY_DSN are set; without them these calls are no-ops.
import { SpanStatusCode, trace, type Attributes, type Span } from "@opentelemetry/api";
import { redact } from "../redact/index.ts";

const tracer = () => trace.getTracer("maple");

/** Runs `fn` in a span. Attributes are redacted; only primitives are kept (OTel rule). */
export async function withSpan<T>(name: string, attributes: Record<string, unknown>, fn: (span: Span) => Promise<T>): Promise<T> {
  return tracer().startActiveSpan(name, { attributes: safeAttributes(attributes) }, async (span) => {
    try {
      return await fn(span);
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR, message: error instanceof Error ? error.name : "error" });
      throw error;
    } finally {
      span.end();
    }
  });
}

export function safeAttributes(input: Record<string, unknown>): Attributes {
  const out: Attributes = {};
  for (const [k, v] of Object.entries(redact(input) as Record<string, unknown>)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = v;
  }
  return out;
}
