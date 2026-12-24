// GET /v1/merchant/stores/{id}/menu/draft (specs/02 §12, MANAGER+): the single DRAFT, created from PUBLISHED on first call.
import type { DraftResponse } from "@maple/contracts";
import type { MerchantActor } from "../access/index.ts";
import { createDraft, draftView, findDraft } from "./draftRows.ts";
import { inStore, type CatalogDeps } from "./storeScope.ts";

export async function getMenuDraft(deps: CatalogDeps, actor: MerchantActor, input: { readonly storeId: string }): Promise<DraftResponse> {
  // The store row lock serializes the first-call creation; two editors opening at once get the same draft.
  // The draft row is locked too: read in the middle of a save, a group could show without its options.
  return inStore(deps, actor, input.storeId, "MANAGER", async (tx, store) => {
    const draft = (await findDraft(tx, store.id, true)) ?? (await createDraft(tx, store, deps.clock.now()));
    return draftView(tx, store, draft);
  }, { lockStore: true });
}
