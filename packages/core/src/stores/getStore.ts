// GET /v1/merchant/stores/{id} (STAFF+).
import type { StoreView } from "@maple/contracts";
import type { Clock } from "@maple/domain";
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { readStoreView } from "./storeView.ts";

export interface StoreDeps { readonly pool: Pool; readonly clock: Clock }

export async function getStore(deps: StoreDeps, actor: MerchantActor, storeId: string): Promise<StoreView> {
  requireRole(actor, storeId, "STAFF");
  return withActor(deps.pool, merchantDbContext(actor), (tx) => readStoreView(tx, storeId, deps.clock.now()));
}
