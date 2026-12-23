// Agent-channel kill switches (specs/06 §10, 09 §3): channel.<host>, mcp.guest_carts, mcp.write_tools. Fail closed: no
// GLOBAL row means OFF. Reads keep working when writes are paused; a paused host gets CHANNEL_PAUSED everywhere stateful.
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import type { CartChannel } from "../cart/index.ts";
import { capabilityEnabled } from "../access/index.ts";

const HOST_KEY: Partial<Record<CartChannel, string>> = {
  CHATGPT: "channel.chatgpt", CLAUDE: "channel.claude", OTHER_MCP: "channel.other_mcp",
};

export interface ChannelUse {
  readonly channel: CartChannel;
  /** The tool changes state (carts, quotes, checkouts, cancels, issues). */
  readonly write: boolean;
  /** The caller acts through a guest cart token rather than a linked account. */
  readonly guest: boolean;
}

export async function assertChannelOpen(deps: { readonly pool: Pool }, use: ChannelUse): Promise<void> {
  const keys = [HOST_KEY[use.channel], use.write ? "mcp.write_tools" : undefined, use.write && use.guest ? "mcp.guest_carts" : undefined]
    .filter((k): k is string => k !== undefined);
  if (keys.length === 0) return;
  const open = await withActor(deps.pool, { kind: "anonymous" }, async (tx) => {
    for (const key of keys) if (!(await capabilityEnabled(tx, key))) return false;
    return true;
  });
  if (!open) throw new AppError("CHANNEL_PAUSED", "Ordering through this assistant is paused right now. Please try again later.");
}
