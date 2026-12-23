// A tool result as the widgets see it: data (structuredContent), _meta and, for isError results, the error's code and
// message. fix_hint is for the agent and is never kept (06 §5). `message` is the server's English text for the agent;
// widgets show catalog copy chosen by `code` instead (errorText.ts, M8 A3).
export interface WidgetError {
  readonly code: string;
  /** The server's English text for the agent. Not shown to the user (see errorText.ts). */
  readonly message: string;
}

export interface ToolOutcome {
  readonly ok: boolean;
  readonly data: unknown;
  readonly meta: Readonly<Record<string, unknown>>;
  readonly error: WidgetError | null;
}

interface RawToolResult {
  readonly isError?: boolean | undefined;
  readonly structuredContent?: unknown;
  readonly _meta?: unknown;
}

function record(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function readError(structured: unknown): WidgetError {
  const err = record(record(structured).error);
  const code = typeof err.code === "string" ? err.code.slice(0, 40) : "UNKNOWN";
  const message = typeof err.message === "string" ? err.message.slice(0, 300) : "";
  return { code, message };
}

export function toOutcome(result: RawToolResult): ToolOutcome {
  const meta = record(result._meta);
  if (result.isError) return { ok: false, data: null, meta, error: readError(result.structuredContent) };
  return { ok: true, data: result.structuredContent ?? null, meta, error: null };
}

/** For failures that never reached the server (no host, transport error): the widget shows its generic text. */
export function failedOutcome(code: string): ToolOutcome {
  return { ok: false, data: null, meta: {}, error: { code, message: "" } };
}

export function metaValue(outcome: ToolOutcome, key: string): unknown {
  return outcome.meta[key];
}
