// Idempotency keys for agent tool calls (specs/06 §5, EC-025). A host retry of the same call maps to the same key;
// a caller-chosen key is bound to the actor and tool first, so it can never replay another actor's stored result.
import { createHash } from "node:crypto";
import { canonicalJson } from "@maple/domain";

const SECRET_ARGS = new Set(["idempotency_key", "cart_token"]);

export function toolIdempotencyKey(
  given: string | undefined, actor: string, tool: string, args: Readonly<Record<string, unknown>>, revision: number | null,
): string {
  if (given) return `mcp:${tool}:${createHash("sha256").update(`${actor}|${given}`).digest("base64url").slice(0, 32)}`;
  const rest = Object.fromEntries(Object.entries(args).filter(([k]) => !SECRET_ARGS.has(k)));
  const derived = createHash("sha256").update(`${actor}|${tool}|${canonicalJson(rest)}|${revision ?? "-"}`).digest("base64url");
  return `mcp:${tool}:${derived.slice(0, 32)}`;
}
