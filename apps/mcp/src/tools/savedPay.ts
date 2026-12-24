// Who may pay from a chat at all (specs/06 §5.9b): a connected person, in an app that shows our cards, with both permissions.
import type { SavedPayOffer } from "@maple/contracts";
import { offerSavedPay, type ChatApp, type CustomerActor } from "@maple/core";
import type { ToolContext } from "./defineTool.ts";

/**
 * The assistant this is, if it draws our cards. Elsewhere there is no button to tap, so there is no code either. The
 * User-Agent is only a claim; the client id comes from the verified token, so another app can't pass itself off as Claude.
 */
export function chatApp(ctx: ToolContext): ChatApp | null {
  const { channel, showsCards } = ctx.request;
  if (!showsCards || (channel !== "CLAUDE" && channel !== "CHATGPT") || ctx.caller.kind !== "linked") return null;
  const known = ctx.services.savedPayClients;
  if (known === "ANY" || known[channel].has(ctx.caller.clientId)) return channel;
  if (ctx.caller.scopes.includes("payments:use_saved")) ctx.services.onUnlistedApp?.(channel, ctx.caller.clientId);
  return null;
}

/** For the total's `_meta` only. Null: the total comes with the payment link, as always. */
export async function savedPayOffer(ctx: ToolContext, actor: CustomerActor, quoteId: string): Promise<SavedPayOffer | null> {
  const app = chatApp(ctx);
  if (!app || actor.kind !== "user" || ctx.caller.kind !== "linked" || !ctx.caller.scopes.includes("payments:use_saved")) return null;
  return offerSavedPay(ctx.services.commerce, { userId: actor.userId, app }, quoteId);
}
