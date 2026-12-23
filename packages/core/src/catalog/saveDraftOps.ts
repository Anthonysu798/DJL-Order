// The one way edits reach the DRAFT, from the editor (02 §12) and from a spreadsheet (02 §5.2): apply, refuse what the
// tables can't hold or the text screen blocks, store, and restart review.
import { AppError, type DraftResponse } from "@maple/contracts";
import { DomainError, applyMenuOps, validateMenu, type MenuContent, type MenuErrorCode, type MenuIssue, type MenuOp } from "@maple/domain";
import type { ClientBase } from "pg";
import { draftView, publishedContent, saveDraftMeta, type DraftRow } from "./draftRows.ts";
import { contentHash } from "./menuHash.ts";
import { writeMenuContent } from "./menuRows.ts";
import { issueToWire } from "./menuWire.ts";
import type { StoreRow } from "./storeScope.ts";

/**
 * Findings the tables cannot hold (NOT NULL, CHECK, UNIQUE and FK constraints in 01 §3): the edit is refused with
 * field-level errors instead of being saved. Other findings (restricted items, nesting, warnings) are saved and
 * reported, and publish decides on them (§7).
 */
const UNSTORABLE: ReadonlySet<MenuErrorCode> = new Set<MenuErrorCode>([
  "NO_PRICE", "NO_TAX_CATEGORY", "PRICE_OUT_OF_RANGE", "BAD_GROUP_BOUNDS", "DUPLICATE_STABLE_KEY", "UNKNOWN_REFERENCE",
]);

const sameIssue = (a: MenuIssue, b: MenuIssue) => a.code === b.code && a.stableKey === b.stableKey && a.field === b.field;

function apply(current: MenuContent, ops: readonly MenuOp[]): MenuContent {
  try {
    return applyMenuOps(current, ops);
  } catch (error) {
    if (error instanceof DomainError) throw new AppError("VALIDATION_FAILED", error.message, { reason: error.code, ...error.details });
    throw error;
  }
}

/**
 * §8: names are hard-blocked at write time. Only names this patch introduced are refused, so a menu whose old text
 * trips a newer pattern list can still be opened and fixed (publish blocks it until then).
 */
function refuseUnsafe(before: readonly MenuIssue[], after: readonly MenuIssue[]): void {
  const blockedNames = after.filter((e) => e.code === "UNSAFE_TEXT" && e.field !== "description" && !before.some((b) => sameIssue(b, e)));
  if (blockedNames.length > 0) throw new AppError("UNSAFE_TEXT", "Menu text was blocked by the safety screen", { errors: blockedNames.map(issueToWire) });
  const unstorable = after.filter((e) => UNSTORABLE.has(e.code as MenuErrorCode));
  if (unstorable.length > 0) throw new AppError("MENU_INVALID", "The draft cannot be saved with these errors", { errors: unstorable.map(issueToWire) });
}

export interface DraftEdit { readonly draft: DraftRow; readonly current: MenuContent; readonly ops: readonly MenuOp[]; readonly now: Date }

export async function saveDraftOps(tx: ClientBase, store: StoreRow, edit: DraftEdit): Promise<DraftResponse> {
  const { draft, current, now } = edit;
  const base = await publishedContent(tx, store);
  const next = apply(current, edit.ops);
  refuseUnsafe(validateMenu(current, base).errors, validateMenu(next, base).errors);
  const stored = await writeMenuContent(tx, draft.id, next, { now });
  const hash = contentHash(stored);
  // Any edit restarts review: an earlier admin approval covered different text (AT-003).
  await saveDraftMeta(tx, draft.id, hash, validateMenu(stored, base), "NONE");
  return draftView(tx, store, { ...draft, contentHash: hash, reviewStatus: "NONE" }, stored);
}
