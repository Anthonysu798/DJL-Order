// UUIDv7 (RFC 9562): 48-bit Unix ms timestamp + random bits. Time-ordered primary keys (specs/01 §1).
import { randomBytes } from "node:crypto";

export function uuidv7(nowMs: number = Date.now()): string {
  const bytes = randomBytes(16);
  const ts = BigInt(nowMs);
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70; // version 7
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // RFC 4122 variant
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const PREFIXES = { order: "ord_", checkout: "chk_", cart: "crt_", store: "str_", item: "itm_" } as const;
export type PublicIdKind = keyof typeof PREFIXES;

/** Public id shown in URLs and tool results, e.g. ord_0193…; the prefix says what it is. */
export function toPublicId(kind: PublicIdKind, uuid: string): string {
  return PREFIXES[kind] + uuid.replace(/-/g, "");
}

export function fromPublicId(kind: PublicIdKind, publicId: string): string | null {
  const prefix = PREFIXES[kind];
  if (!publicId.startsWith(prefix)) return null;
  const hex = publicId.slice(prefix.length);
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
