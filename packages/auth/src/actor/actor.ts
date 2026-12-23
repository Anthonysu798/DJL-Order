// Who is calling (specs/00 §5 step 1). Built at the edge, passed to core, turned into RLS context by db.
// `anonymous` is the MCP no-token mode (specs/06 §4); it can only read the public catalog.
import { type Scope } from "../tokens/index.ts";

export type Channel = "CHATGPT" | "CLAUDE" | "OTHER_MCP" | "WEB" | "APP";
export type ActorKind = "anonymous" | "customer" | "guest" | "merchant_user" | "admin" | "system" | "provider";

export interface Actor {
  readonly kind: ActorKind;
  readonly userId?: string;
  readonly guestCartIds: readonly string[];
  readonly merchantIds: readonly string[];
  readonly roles: readonly string[];
  readonly scopes: readonly Scope[];
  readonly channel: Channel;
  /** OAuth client id of the agent host (for audit and per-client limits). Never a user identifier. */
  readonly clientId?: string;
}

export function anonymousActor(channel: Channel): Actor {
  return { kind: "anonymous", guestCartIds: [], merchantIds: [], roles: [], scopes: [], channel };
}

export function guestActor(channel: Channel, cartId: string): Actor {
  return { kind: "guest", guestCartIds: [cartId], merchantIds: [], roles: [], scopes: [], channel };
}

export function customerActor(input: { userId: string; scopes: readonly Scope[]; channel: Channel; clientId?: string }): Actor {
  return {
    kind: "customer", userId: input.userId, guestCartIds: [], merchantIds: [], roles: [],
    scopes: input.scopes, channel: input.channel, ...(input.clientId ? { clientId: input.clientId } : {}),
  };
}

export function hasScope(actor: Actor, scope: Scope): boolean {
  return actor.scopes.includes(scope);
}
