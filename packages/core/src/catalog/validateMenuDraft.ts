// POST /v1/merchant/stores/{id}/menu/draft/validate (specs/02 §7, §12, MANAGER+): findings without publishing.
import { AppError, type ValidationReport } from "@maple/contracts";
import { validateMenu } from "@maple/domain";
import type { MerchantActor } from "../access/index.ts";
import { findDraft, publishedContent, saveDraftMeta } from "./draftRows.ts";
import { readMenuContent } from "./menuRows.ts";
import { reportToWire } from "./menuWire.ts";
import { inStore, type CatalogDeps } from "./storeScope.ts";

export async function validateMenuDraft(deps: CatalogDeps, actor: MerchantActor, input: { readonly storeId: string }): Promise<ValidationReport> {
  return inStore(deps, actor, input.storeId, "MANAGER", async (tx, store) => {
    const draft = await findDraft(tx, store.id, true);
    if (!draft) throw new AppError("NOT_FOUND", "This store has no menu draft");
    const validation = validateMenu(await readMenuContent(tx, draft.id), await publishedContent(tx, store));
    // Patterns can change between edits (injectionPatterns version), so the stored report is refreshed too.
    await saveDraftMeta(tx, draft.id, draft.contentHash, validation, draft.reviewStatus);
    return reportToWire(validation);
  });
}
