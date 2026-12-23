// One idempotency key per user action (AGENTS §5): a host that re-delivers a tools/call cannot add an item twice.
// Format matches contracts IdempotencyKeyInput (^[A-Za-z0-9_.:-]{8,128}$).
export function newIdempotencyKey(prefix: string): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `w:${prefix}:${hex}`;
}
