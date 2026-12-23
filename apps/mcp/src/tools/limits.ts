// Applies a 06 §10 limit inside a handler; exceeding it is a RATE_LIMITED refusal carrying retry_after_s.
import { ipSubject, type Limit } from "../limits/index.ts";
import type { ToolContext } from "./defineTool.ts";
import { ToolRefusal } from "./errors.ts";

export async function enforce(ctx: ToolContext, limit: Limit, subject: string): Promise<void> {
  const retry = await ctx.services.limiter.hit(limit, subject);
  if (retry !== null) {
    throw new ToolRefusal("RATE_LIMITED", "Too many requests.", "Wait retry_after_s seconds before trying again. Do not retry in a loop.", {
      retryable: true, details: { retry_after_s: retry },
    });
  }
}

export function byIp(ctx: ToolContext): string {
  return `ip:${ipSubject(ctx.request.ip)}`;
}

/** How much more one egress IP may do than one user when a host user id is present (ChatGPT calls from shared IPs). */
export const SHARED_IP_CEILING = 20;

/** Guest limits (06 §10): per host user when the host sends one, with the IP kept as a much higher ceiling (a forged
 *  id can only reach the ceiling); per IP otherwise (review M1). */
export async function enforceGuest(ctx: ToolContext, limit: Limit): Promise<void> {
  if (!ctx.hostSubject) return enforce(ctx, limit, byIp(ctx));
  await enforce(ctx, limit, `host:${ctx.hostSubject}`);
  await enforce(ctx, { ...limit, name: `${limit.name}.ip`, max: limit.max * SHARED_IP_CEILING }, byIp(ctx));
}
