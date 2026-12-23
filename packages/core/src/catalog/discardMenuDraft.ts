// Discard the DRAFT (specs/02 §5.1, MANAGER+): the live menu is untouched; the next GET starts a fresh copy.
import { AppError } from "@maple/contracts";
import type { ClientBase } from "pg";
import type { MerchantActor } from "../access/index.ts";
import { findDraft } from "./draftRows.ts";
import { deleteMenuRows } from "./menuRows.ts";
import { inStore, type CatalogDeps } from "./storeScope.ts";

/** Deletes a draft's rows and the version row. 0012 triggers refuse this for anything that is not a DRAFT. */
export async function deleteDraft(tx: ClientBase, draftId: string): Promise<void> {
  await deleteMenuRows(tx, draftId);
  await tx.query("DELETE FROM menu_versions WHERE id = $1 AND status = 'DRAFT'", [draftId]);
}

export async function discardMenuDraft(deps: CatalogDeps, actor: MerchantActor, input: { readonly storeId: string }): Promise<{ discarded: true }> {
  return inStore(deps, actor, input.storeId, "MANAGER", async (tx, store) => {
    const draft = await findDraft(tx, store.id, true);
    if (!draft) throw new AppError("NOT_FOUND", "This store has no menu draft");
    await deleteDraft(tx, draft.id);
    return { discarded: true as const };
  });
}
