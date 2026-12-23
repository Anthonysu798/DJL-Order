// POST /v1/merchant/stores/{id}/menu/import/csv (specs/02 §5.2, §12, CAT-015, MANAGER+): a spreadsheet joins the DRAFT.
// Good rows are saved, bad ones are listed by line; nothing goes live until someone publishes.
import { AppError, type MenuCsvImportResponse } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { csvMenuOps, readMenuCsv } from "@maple/domain";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { createDraft, draftView, findDraft } from "./draftRows.ts";
import { newStableKey } from "./menuHash.ts";
import { readMenuContent } from "./menuRows.ts";
import { allKeys } from "./opsFromWire.ts";
import { saveDraftOps } from "./saveDraftOps.ts";
import { inStore, type CatalogDeps } from "./storeScope.ts";

/** Reading and screening a thousand rows is real work; an owner fixing a file needs far fewer tries than this. */
const PER_STORE: SharedLimit = { name: "menu.csv", max: 30, windowMs: 10 * 60_000 };
const MAX_LISTED = 500;
/** What the editor and the public menu can carry (contracts MenuWire). */
const MAX = { categories: 100, items: 1_000, groups: 200 };

const unusable = (reason: string, details: Record<string, unknown> = {}) => new AppError("VALIDATION_FAILED", "This file can't be used as a menu", { reason, ...details });

/** UTF-8 only: guessing another encoding would quietly turn Chinese or French names into other letters. */
function decode(bytes: Uint8Array): string {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!text.includes("\0")) return text;
  } catch { /* the same answer below */ }
  throw unusable("CSV_ENCODING");
}

export async function importMenuCsv(
  deps: CatalogDeps, actor: MerchantActor, input: { readonly storeId: string; readonly read: () => Promise<Uint8Array> },
): Promise<MenuCsvImportResponse> {
  requireRole(actor, input.storeId, "MANAGER"); // before any of the file is read
  const wait = await hitSharedLimit(deps, PER_STORE, input.storeId);
  if (wait !== null) throw new AppError("RATE_LIMITED", "Too many uploads. Wait a few minutes and try again.", { retry_after_s: wait });
  const file = readMenuCsv(decode(await input.read()));
  if (!file.ok) throw unusable(`CSV_${file.problem}`, file.columns ? { columns: file.columns } : {});
  return inStore(deps, actor, input.storeId, "MANAGER", async (tx, store) => {
    const now = deps.clock.now();
    const draft = (await findDraft(tx, store.id, true)) ?? (await createDraft(tx, store, now));
    const current = await readMenuContent(tx, draft.id);
    const taken = allKeys(current);
    const plan = csvMenuOps(current, file.items, { category: () => uuidv7(now.getTime()), named: (name) => newStableKey(name, taken) });
    const size = (op: string) => plan.ops.filter((o) => o.op === op && "isNew" in o && o.isNew).length;
    if (current.categories.length + size("upsert_category") > MAX.categories || current.items.length + plan.added > MAX.items || current.groups.length + size("upsert_group") > MAX.groups) {
      throw unusable("CSV_MENU_TOO_LARGE");
    }
    return {
      draft: plan.ops.length === 0 ? await draftView(tx, store, draft, current) : await saveDraftOps(tx, store, { draft, current, ops: plan.ops, now }),
      added: plan.added, updated: plan.updated, skipped_rows: file.rows - file.items.length, row_errors: file.errors.slice(0, MAX_LISTED),
    };
  }, { lockStore: true });
}
