// PATCH /v1/merchant/stores/{id}/menu/draft (specs/02 §5.1, §8, §12, MANAGER+): apply editor operations to the DRAFT.
import { AppError, type DraftPatchRequest, type DraftResponse } from "@maple/contracts";
import type { MerchantActor } from "../access/index.ts";
import { findDraft } from "./draftRows.ts";
import { readMenuContent } from "./menuRows.ts";
import { opsFromWire } from "./opsFromWire.ts";
import { saveDraftOps } from "./saveDraftOps.ts";
import { inStore, type CatalogDeps } from "./storeScope.ts";

export async function editMenuDraft(
  deps: CatalogDeps, actor: MerchantActor, input: { readonly storeId: string; readonly request: DraftPatchRequest },
): Promise<DraftResponse> {
  return inStore(deps, actor, input.storeId, "MANAGER", async (tx, store) => {
    const draft = await findDraft(tx, store.id, true);
    if (!draft) throw new AppError("NOT_FOUND", "This store has no menu draft");
    if (draft.contentHash.toString("hex") !== input.request.expected_hash) {
      throw new AppError("REVISION_CONFLICT", "The draft changed since you loaded it", { content_hash: draft.contentHash.toString("hex") });
    }
    const now = deps.clock.now();
    const current = await readMenuContent(tx, draft.id);
    return saveDraftOps(tx, store, { draft, current, ops: opsFromWire(input.request.operations, current, now), now });
  });
}
