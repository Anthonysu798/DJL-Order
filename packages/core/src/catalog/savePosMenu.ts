// A till's menu → our DRAFT, and live by itself when nobody needs to look (specs/02 §10.3, §11). Runs in the worker's
// transaction with the store row locked, so a person's edit or publish comes before or after it, never in between.
// Never touched here: `item_availability`, so a dish marked sold out by hand stays sold out.
import { uuidv7 } from "@maple/db";
import { goLiveHolds, mergePosMenu, validateMenu, withoutUnused, type GoLiveHold, type MenuContent, type MenuErrorCode } from "@maple/domain";
import type { ClientBase } from "pg";
import { deleteDraft } from "./discardMenuDraft.ts";
import { findDraft, saveDraftMeta, type DraftRow } from "./draftRows.ts";
import { contentHash } from "./menuHash.ts";
import { readMenuContent, writeMenuContent } from "./menuRows.ts";
import { cleanMenuText } from "./menuText.ts";
import { makeLive } from "./publishMenu.ts";

export interface PosMenuInput {
  readonly storeId: string;
  readonly content: MenuContent;
  /** The till's own version, for `menu_versions.source_ref`. */
  readonly sourceRef: string | null;
  readonly preferPosTax: boolean;
  readonly now: Date;
}

export interface PosMenuResult {
  /** NOTHING: no dish could be sold, so nothing was written. REVIEW: a draft waits for a person. */
  readonly outcome: "NOTHING" | "UNCHANGED" | "PUBLISHED" | "REVIEW";
  readonly holds: readonly GoLiveHold[];
  /** Hash of the waiting draft: one notice per different menu. */
  readonly draftHash: string | null;
  readonly noTax: number;
  readonly noPrice: number;
}

/** What the tables can't hold (01 §3 CHECKs): such a dish is left out instead of losing the whole menu. */
const UNSTORABLE: ReadonlySet<string> = new Set<MenuErrorCode>(["PRICE_OUT_OF_RANGE", "BAD_GROUP_BOUNDS", "DUPLICATE_STABLE_KEY", "UNKNOWN_REFERENCE", "NESTING_TOO_DEEP"]);

function storable(content: MenuContent): MenuContent {
  let next = content;
  for (let pass = 0; pass < 3; pass++) {
    const bad = new Set(validateMenu(next, null).errors.filter((e) => UNSTORABLE.has(e.code)).flatMap((e) => (e.stableKey === undefined ? [] : [e.stableKey])));
    if (bad.size === 0) return next;
    next = withoutUnused({ ...next, items: next.items.filter((i) => !bad.has(i.stableKey) && !i.groupKeys.some((g) => bad.has(g))) });
  }
  throw new Error("the till's menu can't be stored");
}

/** Category keys are row ids: fresh ones for every write. */
function withRowKeys(content: MenuContent, now: Date): MenuContent {
  const ids = new Map(content.categories.map((c) => [c.key, uuidv7(now.getTime())]));
  return { ...content, categories: content.categories.map((c) => ({ ...c, key: ids.get(c.key) ?? c.key })), items: content.items.map((i) => ({ ...i, categoryKey: ids.get(i.categoryKey) ?? i.categoryKey })) };
}

async function draftToWrite(tx: ClientBase, storeId: string, draft: DraftRow | null, sourceRef: string | null, hash: Buffer, now: Date): Promise<string> {
  if (draft) {
    await tx.query("UPDATE menu_versions SET source = 'POS_SYNC', source_ref = $2 WHERE id = $1 AND status = 'DRAFT'", [draft.id, sourceRef]);
    return draft.id;
  }
  const id = uuidv7(now.getTime());
  await tx.query(
    `INSERT INTO menu_versions (id, store_id, version_no, source, status, content_hash, review_status, source_ref)
     SELECT $1, $2, coalesce(max(version_no), 0) + 1, 'POS_SYNC', 'DRAFT', $3, 'NONE', $4 FROM menu_versions WHERE store_id = $2`, [id, storeId, hash, sourceRef]);
  return id;
}

/** The menu a person last put live. Menus that went live by themselves since then are no yardstick for the next one. */
async function approvedMenu(tx: ClientBase, storeId: string, activeId: string | null, live: MenuContent | null): Promise<MenuContent | null> {
  const { rows } = await tx.query<{ id: string }>(
    "SELECT id FROM menu_versions WHERE store_id = $1 AND published_by IS NOT NULL AND published_at IS NOT NULL ORDER BY published_at DESC, version_no DESC LIMIT 1", [storeId]);
  const id = rows[0]?.id;
  return !id || id === activeId ? live : readMenuContent(tx, id);
}

export async function savePosMenu(tx: ClientBase, input: PosMenuInput): Promise<PosMenuResult> {
  const { storeId, now } = input;
  const { rows } = await tx.query<{ active: string | null }>("SELECT active_menu_version_id AS active FROM stores WHERE id = $1 FOR UPDATE", [storeId]);
  if (!rows[0]) throw new Error("store not found");
  const activeId = rows[0].active;
  const live = activeId ? await readMenuContent(tx, activeId) : null;
  const draft = await findDraft(tx, storeId, true);
  const working = draft ? await readMenuContent(tx, draft.id) : null;
  // Only opening the menu page makes a draft that equals the live menu: nobody is working on that one.
  const same = (a: MenuContent | null, b: MenuContent | null) => a !== null && b !== null && contentHash(a).equals(contentHash(b));
  const inWork = working !== null && !same(working, live);

  const merge = mergePosMenu(cleanMenuText(input.content), working ?? live, { preferPosTax: input.preferPosTax });
  const content = storable(merge.content);
  const left = { noTax: merge.noTax.length, noPrice: merge.noPrice.length };
  if (content.items.length === 0) return { outcome: "NOTHING", holds: [], draftHash: null, ...left };
  if (same(content, live)) {
    if (draft) await deleteDraft(tx, draft.id);
    return { outcome: "UNCHANGED", holds: [], draftHash: null, ...left };
  }
  const checked = validateMenu(content, live);
  const holds = goLiveHolds(live, live && validateMenu(live, live), content, checked, merge.recheckAllergens.length, await approvedMenu(tx, storeId, activeId, live));
  if (inWork && draft && same(content, working)) return { outcome: "REVIEW", holds, draftHash: draft.contentHash.toString("hex"), ...left };

  const id = await draftToWrite(tx, storeId, draft, input.sourceRef, contentHash(content), now);
  await writeMenuContent(tx, id, withRowKeys(content, now), { carryFrom: draft?.id ?? activeId, now });
  const hash = contentHash(await readMenuContent(tx, id)); // from the rows, as publish and the editor do
  if (holds.length === 0 && !inWork) {
    await makeLive(tx, { id: storeId, activeMenuVersionId: activeId }, id, { hash, validation: checked, publishedBy: null, now });
    return { outcome: "PUBLISHED", holds, draftHash: null, ...left };
  }
  await saveDraftMeta(tx, id, hash, checked, "NONE");
  return { outcome: "REVIEW", holds, draftHash: hash.toString("hex"), ...left };
}
