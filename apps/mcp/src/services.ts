// What tool handlers may use: core use cases bound to this process's infrastructure. Built in container.ts (the only
// file that touches adapters) or by the test harness.
import type { CommerceDeps, LinkedUser, SearchDeps } from "@maple/core";
import type { Limiter } from "./limits/index.ts";

export interface McpServices {
  readonly commerce: CommerceDeps;
  readonly search: SearchDeps;
  readonly resolveUser: (subject: string) => Promise<LinkedUser | null>;
  readonly limiter: Limiter;
  /** Widget HTML by resource name; empty when apps/widgets has not been built. */
  readonly widgets: ReadonlyMap<string, string>;
}
