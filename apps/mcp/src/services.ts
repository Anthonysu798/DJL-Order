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
  /** Whether the page behind a group order's link works right now (friendsPage.ts). */
  readonly friendsCanJoin: () => Promise<boolean>;
  readonly savedPayClients: SavedPayClients;
  /** Told about an app that could pay but is not on the list, so somebody can add it. */
  readonly onUnlistedApp?: (app: ChatApp, clientId: string) => void;
  /** A tool broke in a way nobody foresaw. The assistant only hears "something went wrong", so this is the only trace of it. */
  readonly onToolError?: (tool: string, error: unknown) => void;
  /** Widget HTML by resource name; empty when apps/widgets has not been built. */
  readonly widgets: ReadonlyMap<string, string>;
}
