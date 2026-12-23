// The PII key as deps carry it: 32 bytes, or 64 while it is being changed (new key, then the one it replaces).
const HEX = /^[0-9a-f]{64}$/;

export function piiRing(currentHex: string, previousHex?: string): Uint8Array {
  if (!HEX.test(currentHex) || (previousHex !== undefined && !HEX.test(previousHex))) throw new Error("A PII key is 64 hex characters");
  if (currentHex === previousHex) throw new Error("PII_KEY_PREVIOUS_HEX must be the old key, not the new one");
  return Buffer.from(currentHex + (previousHex ?? ""), "hex");
}
