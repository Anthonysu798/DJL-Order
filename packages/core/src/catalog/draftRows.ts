// The single DRAFT menu version of a store (specs/02 §5.1, 0012 one-draft index) and its response shape.
import type { DraftResponse, ReviewStatusWire } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { countMenuChanges, validateMenu, type MenuContent } from "@maple/domain";
import type { ClientBase } from "pg";
import { contentHash } from "./menuHash.ts";
import { readMenuContent, writeMenuContent } from "./menuRows.ts";
import { contentToWire, reportToWire } from "./menuWire.ts";
import type { StoreRow } from "./storeScope.ts";

export interface DraftRow {
  readonly id: string;
  readonly versionNo: number;
  readonly contentHash: Buffer;
  readonly reviewStatus: ReviewStatusWire;
}

interface DraftDbRow { id: string; version_no: number; content_hash: Buffer; review_status: ReviewStatusWire }
const toDraft = (r: DraftDbRow): DraftRow => ({ id: r.id, versionNo: r.version_no, contentHash: r.content_hash, reviewStatus: r.review_status });

export async function findDraft(tx: ClientBase, storeId: string, lock = false): Promise<DraftRow | null> {
  const { rows } = await tx.query<DraftDbRow>(
    `SELECT id, version_no, content_hash, review_status FROM menu_versions WHERE store_id = $1 AND status = 'DRAFT'${lock ? " FOR UPDATE" : ""}`,
    [storeId]);
  return rows[0] ? toDraft(rows[0]) : null;
}

/** Category keys are row ids, so a copy needs fresh ones (the published rows keep theirs). */
function withFreshCategoryKeys(content: MenuContent, now: Date): MenuContent {
  const fresh = new Map(content.categories.map((c) => [c.key, uuidv7(now.getTime())]));
  return {
    categories: content.categories.map((c) => ({ ...c, key: fresh.get(c.key) ?? c.key })),
    items: content.items.map((i) => ({ ...i, categoryKey: fresh.get(i.categoryKey) ?? i.categoryKey })),
    groups: content.groups,
  };
}

/** Creates the DRAFT as a copy of the active PUBLISHED version (or empty), version_no = max + 1, source MANUAL. */
export async function createDraft(tx: ClientBase, store: StoreRow, now: Date): Promise<DraftRow> {
  const base = store.activeMenuVersionId;
  const content = base ? withFreshCategoryKeys(await readMenuContent(tx, base), now) : { categories: [], items: [], groups: [] };
  const { rows } = await tx.query<{ next: number }>(
    "SELECT coalesce(max(version_no), 0) + 1 AS next FROM menu_versions WHERE store_id = $1", [store.id]);
  const id = uuidv7(now.getTime());
  const versionNo = rows[0]?.next ?? 1;
  await tx.query(
    `INSERT INTO menu_versions (id, store_id, version_no, source, status, content_hash, review_status)
     VALUES ($1, $2, $3, 'MANUAL', 'DRAFT', $4, 'NONE')`, [id, store.id, versionNo, contentHash(content)]);
  const stored = await writeMenuContent(tx, id, content, { carryFrom: base, now });
  const hash = contentHash(stored);
  await saveDraftMeta(tx, id, hash, validateMenu(stored, base ? await readMenuContent(tx, base) : null), "NONE");
  return { id, versionNo, contentHash: hash, reviewStatus: "NONE" };
}

export async function saveDraftMeta(
  tx: ClientBase, draftId: string, hash: Buffer, validation: ReturnType<typeof validateMenu>, reviewStatus: ReviewStatusWire,
): Promise<void> {
  await tx.query(
    "UPDATE menu_versions SET content_hash = $2, validation_report = $3, review_status = $4 WHERE id = $1 AND status = 'DRAFT'",
    [draftId, hash, JSON.stringify(reportToWire(validation)), reviewStatus]);
}

export async function publishedContent(tx: ClientBase, store: StoreRow): Promise<MenuContent | null> {
  return store.activeMenuVersionId ? readMenuContent(tx, store.activeMenuVersionId) : null;
}

export async function draftView(tx: ClientBase, store: StoreRow, draft: DraftRow, known?: MenuContent): Promise<DraftResponse> {
  const content = known ?? (await readMenuContent(tx, draft.id));
  const base = await publishedContent(tx, store);
  return {
    draft_version_id: draft.id,
    version_no: draft.versionNo,
    content_hash: draft.contentHash.toString("hex"),
    base_version_id: store.activeMenuVersionId,
    review_status: draft.reviewStatus,
    menu: contentToWire(content),
    changes_count: countMenuChanges(base, content),
    validation: reportToWire(validateMenu(content, base)),
  };
}
