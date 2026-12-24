// Features that need the api's own app_system login (ADMIN_DATABASE_URL). Without it they are off however their switch
// stands, and nobody would notice: search still says "delivers", the button is simply gone. So: one list, one check.
// It is written to the log as an error at start and whenever the answer changes, and /readyz names the switches. The api
// stays ready: ordering, paying and pickup work without that login. (The staff console can't show it: it needs the login too.)
import type { Logger } from "@maple/observability";
import type { Pool } from "pg";

/** Switches of the features that open the system pool in container.ts. Add yours here when you add such a feature. */
export const NEEDS_SYSTEM_LOGIN = ["delivery.uber_direct", "delivery.doordash_drive", "cart.group", "growth.earn", "pos.square", "pos.deliverect"] as const;

/** Switches that are on while their feature can't work. Empty when the login is set. Never throws: a database that is out
 *  of reach is /readyz's own answer. */
export function systemLoginCheck(i: { readonly pool: Pick<Pool, "query">; readonly hasSystemLogin: boolean; readonly logger: Logger }): () => Promise<readonly string[]> {
  let said = "";
  return async () => {
    if (i.hasSystemLogin) return [];
    try {
      const { rows } = await i.pool.query<{ key: string }>("SELECT key FROM capabilities WHERE scope_kind = 'GLOBAL' AND enabled AND key = ANY($1::text[]) ORDER BY key", [[...NEEDS_SYSTEM_LOGIN]]);
      const off = rows.map((r) => r.key);
      if (off.join() !== said && off.length > 0) i.logger.error("features.off_without_system_login", { switches: off.join(", "), fix: "set ADMIN_DATABASE_URL on the api" });
      said = off.join();
      return off;
    } catch { return []; }
  };
}
