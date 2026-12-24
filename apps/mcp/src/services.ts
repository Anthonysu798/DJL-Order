// What tool handlers may use: core use cases bound to this process's infrastructure. Built in container.ts (the only
// file that touches adapters) or by the test harness.
import type { ChatApp, CommerceDeps, LinkedUser, SearchDeps } from "@maple/core";
import type { Limiter } from "./limits/index.ts";

/** Client ids, from the verified sign-in token, that may pay with a saved card, per assistant. "ANY": local development only. */
export type SavedPayClients = "ANY" | Readonly<Record<ChatApp, ReadonlySet<string>>>;

export interface McpServices {
  readonly commerce: CommerceDeps;
  readonly search: SearchDeps;
  readonly resolveUser: (subject: string) => Promise<LinkedUser | null>;
  readonly limiter: Limiter;
  readonly savedPayClients: SavedPayClients;
  /** Widget HTML by resource name; empty when apps/widgets has not been built. */
  readonly widgets: ReadonlyMap<string, string>;
}
