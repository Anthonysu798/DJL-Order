// Opaque page cursor: offset + ranking version, base64url JSON. A cursor from another ranking version is refused.
import { AppError } from "@maple/contracts";

export function encodeCursor(offset: number, version: string): string {
  return Buffer.from(JSON.stringify({ o: offset, v: version })).toString("base64url");
}

export function decodeCursor(cursor: string, version: string): number {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof parsed === "object" && parsed !== null && "o" in parsed && "v" in parsed) {
      const { o, v } = parsed as { o: unknown; v: unknown };
      if (v === version && typeof o === "number" && Number.isSafeInteger(o) && o >= 0 && o <= 200) return o;
    }
  } catch {
    // fall through to the error below
  }
  throw new AppError("VALIDATION_FAILED", "This page link has expired. Search again.", { fields: [{ path: "cursor", code: "invalid" }] });
}
