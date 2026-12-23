// RFC 8785 (JCS) canonical JSON: same value → same bytes, whatever key order a client used.
// Used for idempotency request hashes and quote hashes (specs/03 QUOTE-*). Money must already be JSON-safe here.

export function canonicalJson(value: unknown): string {
  return write(value);
}

function write(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean": return value ? "true" : "false";
    case "string": return JSON.stringify(value);
    case "number":
      if (!Number.isFinite(value)) throw new TypeError("canonicalJson: non-finite number");
      return JSON.stringify(Object.is(value, -0) ? 0 : value); // ES number formatting is what JCS specifies
    case "bigint": throw new TypeError("canonicalJson: convert bigint cents with toJsonCents first");
    case "object": break;
    default: throw new TypeError(`canonicalJson: unsupported ${typeof value}`);
  }
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : write(v))).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)); // UTF-16 code unit order, as JCS requires
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${write(v)}`).join(",")}}`;
}
