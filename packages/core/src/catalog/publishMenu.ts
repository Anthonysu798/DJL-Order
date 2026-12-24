// POST /v1/merchant/stores/{id}/menu/publish (specs/02 §5.1, §7, §8; CAT-001, CAT-013, CAT-014, AT-001, AT-003; MANAGER+).
import { AppError, type PublishRequest, type PublishResponse } from "@maple/contracts";
import { priceJumpKeys, validateMenu, type MenuValidation } from "@maple/domain";
import type { ClientBase } from "pg";
import type { MerchantActor } from "../access/index.ts";
import { IDEMPOTENCY_TTL_MS, withIdempotency, type IdempotentResult } from "../idempotency/index.ts";
import { deleteDraft } from "./discardMenuDraft.ts";
import { saveDraftMeta, type DraftRow } from "./draftRows.ts";
import { contentHash } from "./menuHash.ts";
import { readMenuContent } from "./menuRows.ts";
import { issueToWire, reportToWire } from "./menuWire.ts";
import { inStore, type CatalogDeps, type StoreRow } from "./storeScope.ts";

export interface PublishMenuInput {
  readonly storeId: string;
  readonly idempotencyKey: string;
  readonly request: PublishRequest;
}

interface VersionDbRow { id: string; version_no: number; status: string; content_hash: Buffer; review_status: DraftRow["reviewStatus"] }

async function loadDraft(tx: ClientBase, storeId: string, draftId: string): Promise<DraftRow> {
  const { rows } = await tx.query<VersionDbRow>(
    "SELECT id, version_no, status, content_hash, review_status FROM menu_versions WHERE id = $1 AND store_id = $2 FOR UPDATE",
    [draftId, storeId]);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "Menu draft not found");
  if (row.status !== "DRAFT") throw new AppError("VERSION_IMMUTABLE", "Only a draft can be published"); // CAT-002
  return { id: row.id, versionNo: row.version_no, contentHash: row.content_hash, reviewStatus: row.review_status };
}

async function versionNo(tx: ClientBase, versionId: string): Promise<number> {
  const { rows } = await tx.query<{ version_no: number }>("SELECT version_no FROM menu_versions WHERE id = $1", [versionId]);
  return rows[0]?.version_no ?? 1;
}

/** §8 / AT-003: a description held for review does not block; it sends the version to the admin queue instead. */
const isReviewHold = (e: MenuValidation["errors"][number]) => e.code === "UNSAFE_TEXT" && e.field === "description";

function enforce(validation: MenuValidation, confirmed: readonly string[]): void {
  const blocking = validation.errors.filter((e) => !isReviewHold(e));
  if (blocking.length > 0) throw new AppError("MENU_INVALID", "The menu has errors that block publishing", { errors: blocking.map(issueToWire) });
  const unconfirmed = priceJumpKeys(validation).filter((k) => !confirmed.includes(k));
  if (unconfirmed.length > 0) {
    throw new AppError("PRICE_JUMP_UNCONFIRMED", "Some prices changed by more than 30%; confirm them to publish", { stable_keys: unconfirmed });
  }
}

/** The one way a draft becomes the live menu. Call it with the store row locked. `publishedBy` null: a till's menu, by itself. */
export async function makeLive(tx: ClientBase, store: Pick<StoreRow, "id" | "activeMenuVersionId">, draftId: string, v: { readonly hash: Buffer; readonly validation: MenuValidation; readonly publishedBy: string | null; readonly now: Date }): Promise<void> {
  if (store.activeMenuVersionId) {
    await tx.query("UPDATE menu_versions SET status = 'SUPERSEDED' WHERE id = $1 AND status = 'PUBLISHED'", [store.activeMenuVersionId]);
  }
  await tx.query(
    `UPDATE menu_versions SET status = 'PUBLISHED', published_at = $2, published_by = $3, content_hash = $4, validation_report = $5
     WHERE id = $1 AND status = 'DRAFT'`,
    [draftId, v.now, v.publishedBy, v.hash, JSON.stringify(reportToWire(v.validation))]);
  await tx.query("UPDATE stores SET active_menu_version_id = $2, version = version + 1 WHERE id = $1", [store.id, draftId]);
}

async function publish(tx: ClientBase, deps: CatalogDeps, actor: MerchantActor, store: StoreRow, request: PublishRequest): Promise<PublishResponse> {
  const draft = await loadDraft(tx, store.id, request.draft_version_id);
  const content = await readMenuContent(tx, draft.id);
  const live = store.activeMenuVersionId ? await readMenuContent(tx, store.activeMenuVersionId) : null;
  // Both hashes come from rows, not from stored hash columns (seeded or older versions may hash differently).
  const hash = contentHash(content);
  if (live && store.activeMenuVersionId && hash.equals(contentHash(live))) {
    await deleteDraft(tx, draft.id); // CAT-014: nothing to publish
    return { version_id: store.activeMenuVersionId, version_no: await versionNo(tx, store.activeMenuVersionId), published: false, status: "PUBLISHED" };
  }
  const validation = validateMenu(content, live);
  enforce(validation, request.confirm_price_jumps);
  if (validation.errors.some(isReviewHold) && draft.reviewStatus !== "APPROVED") {
    await saveDraftMeta(tx, draft.id, hash, validation, "ADMIN_REVIEW");
    return { version_id: draft.id, version_no: draft.versionNo, published: false, status: "IN_REVIEW" };
  }
  await makeLive(tx, store, draft.id, { hash, validation, publishedBy: actor.userId, now: deps.clock.now() });
  // menu.published (cache bust, 02 §12) is not emitted yet: OutboxTopic has no such topic and core/outbox is another lane.
  return { version_id: draft.id, version_no: draft.versionNo, published: true, status: "PUBLISHED" };
}

/**
 * Atomic publish under the store row lock: PUBLISHED + previous SUPERSEDED + stores.active_menu_version_id.
 * Errors (MENU_INVALID, PRICE_JUMP_UNCONFIRMED) roll back, so the idempotency key is not spent on them.
 */
export async function publishMenu(deps: CatalogDeps, actor: MerchantActor, input: PublishMenuInput): Promise<IdempotentResult<PublishResponse>> {
  return inStore(deps, actor, input.storeId, "MANAGER", (tx, store) =>
    withIdempotency(tx, {
      actorKey: `user:${actor.userId}`, operation: "menu.publish", key: input.idempotencyKey, ttlMs: IDEMPOTENCY_TTL_MS.DEFAULT,
      now: deps.clock.now(), request: { store_id: store.id, ...input.request, confirm_price_jumps: [...input.request.confirm_price_jumps].sort() },
    }, async () => ({ status: 200, body: await publish(tx, deps, actor, store, input.request) })),
  { lockStore: true });
}
