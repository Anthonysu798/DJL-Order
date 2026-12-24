// One menu sync (specs/02 §10.3, §11): read the whole menu at the provider, then write it in one transaction. The time kept
// is when reading began, so a change made during a sync is always picked up by the next one.
import { PosTaxCategory } from "@maple/contracts";
import type { CatalogMappingResult, PosAdapter, PosConnectionRef } from "@maple/adapters";
import type { ClientBase, PoolClient } from "pg";
import { savePosMenu } from "../catalog/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { endPosPause, lockConnection, noteOf, setNote, toRef, type ConnectionRow } from "./connectionRows.ts";
import type { PosDeps } from "./posDeps.ts";
import { APPLY_TAXES, UNTAXED } from "./posTaxes.ts";
import { lastPushedMenu, soldOutIsNewer } from "./pushedMenu.ts";
import { applySoldOut } from "./soldOutAtTill.ts";

const MAX_PAGES = 200;
const MAX_READ_MS = 120_000;
/** Dishes the owner sees at the till and would look for here (adapters' warnings). */
const LEFT_OUT: ReadonlySet<string> = new Set(["UNSUPPORTED_MODIFIER_SHAPE", "MODIFIER_LIST_UNSATISFIABLE", "RESTRICTED_ITEM"]);

/** About the restaurant's own menu, so not a fault on our side (POS-008). */
export class MenuTooLong extends Error {}

async function readAll(adapter: PosAdapter, conn: PosConnectionRef): Promise<{ objects: unknown[]; versionRef: string | null }> {
  const objects: unknown[] = [];
  let cursor: string | null = null;
  let versionRef: string | null = null;
  const until = performance.now() + MAX_READ_MS;
  for (let page = 0; page < MAX_PAGES; page++) {
    const p = await adapter.fetchCatalog(conn, cursor);
    objects.push(...p.objects);
    if (p.versionRef !== null && (versionRef === null || p.versionRef.length > versionRef.length || (p.versionRef.length === versionRef.length && p.versionRef > versionRef))) versionRef = p.versionRef;
    if (p.cursor === null) return { objects, versionRef };
    if (performance.now() > until) break;
    cursor = p.cursor;
  }
  throw new MenuTooLong("the menu at the provider is too long to read"); // half a menu must never look like the whole one
}

interface TaxAnswers { readonly mapping: Record<string, PosTaxCategory>; readonly untaxed: PosTaxCategory | null; readonly fresh: boolean }

async function taxAnswers(tx: Pick<ClientBase, "query">, id: string): Promise<TaxAnswers> {
  const { rows } = await tx.query<{ key: string; tax: string; v: string | null }>("SELECT stable_key AS key, external_id AS tax, external_version AS v FROM external_mappings WHERE pos_connection_id = $1 AND entity = 'TAX' ORDER BY external_id", [id]);
  const known = rows.flatMap((r) => { const category = PosTaxCategory.options.find((c) => c === r.key); return category ? [{ tax: r.tax, category }] : []; });
  return {
    mapping: Object.fromEntries(known.filter((k) => k.tax !== UNTAXED).map((k) => [k.tax, k.category])),
    untaxed: known.find((k) => k.tax === UNTAXED)?.category ?? null, fresh: rows.some((r) => r.v === APPLY_TAXES),
  };
}

/**
 * Our keys ↔ theirs. A ticket needs the provider's *sellable* id: for a dish without sizes that is written on its ITEM row;
 * sizes are MODIFIER_OPTION rows. Rows of dishes that left the menu stay, because the live menu may still have them.
 */
async function saveMappings(tx: PoolClient, id: string, m: CatalogMappingResult): Promise<void> {
  const shared = new Map(m.mappings.filter((x) => x.entity === "ITEM").map((x) => [`${x.stableKey} ${x.externalId}`, x.externalVersion]));
  const single = m.variationTargets.filter((t) => t.optionStableKey === null).map((t) => ({ entity: "ITEM", stable_key: t.itemStableKey, external_id: t.externalVariationId, version: shared.get(`${t.itemStableKey} ${t.externalVariationId}`) ?? null }));
  const rest = m.mappings.filter((x) => x.entity !== "ITEM" && x.entity !== "TAX").map((x) => ({ entity: x.entity, stable_key: x.stableKey, external_id: x.externalId, version: x.externalVersion }));
  await tx.query("DELETE FROM external_mappings WHERE pos_connection_id = $1 AND entity = 'ITEM' AND stable_key = ANY($2::text[])", [id, single.map((s) => s.stable_key)]);
  await tx.query(
    `INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id, external_version)
     SELECT $1, r.entity, r.stable_key, r.external_id, r.version FROM jsonb_to_recordset($2::jsonb) AS r(entity text, stable_key text, external_id text, version text)
     ON CONFLICT (pos_connection_id, entity, external_id) DO UPDATE SET stable_key = EXCLUDED.stable_key, external_version = EXCLUDED.external_version`,
    [id, JSON.stringify([...single, ...rest])]);
}

/** Throws the provider's error; the caller decides about waiting and about a permission that ended. */
export async function syncPosMenu(deps: PosDeps, c: ConnectionRow, token: string): Promise<string> {
  const adapter = deps.posAdapter(c.provider);
  if (!adapter) return "NO_ADAPTER";
  const startedAt = deps.clock.now();
  const pushed = adapter.pushedTaxes ? await lastPushedMenu(deps.pool, c.external_location_id) : null;
  if (adapter.pushedTaxes && !pushed) return "NO_MENU";
  const read = pushed ? { objects: pushed.menus, versionRef: `push-${pushed.id}` } : await readAll(adapter, toRef(c, token));
  const taxes = await taxAnswers(deps.pool, c.id);
  const mapped = adapter.mapCatalog(read.objects, { locationId: c.external_location_id, taxMapping: taxes.mapping, now: startedAt, ...(taxes.untaxed ? { untaxedCategory: taxes.untaxed } : {}) });
  return inSystemTx(deps.pool, async (tx) => {
    const now = await lockConnection(tx, c.id);
    if (!now || (now.status !== "ACTIVE" && now.status !== "DEGRADED") || noteOf(now.last_error).disconnecting || now.external_location_id !== c.external_location_id) return "GONE";
    if (JSON.stringify(await taxAnswers(tx, c.id)) !== JSON.stringify(taxes)) return "TAXES_CHANGED"; // answered while we were reading: still due
    await saveMappings(tx, c.id, mapped);
    const saved = await savePosMenu(tx, { storeId: c.store_id, content: mapped.content, sourceRef: read.versionRef, preferPosTax: taxes.fresh, now: startedAt });
    await tx.query("UPDATE pos_connections SET last_catalog_sync_at = $2 WHERE id = $1", [c.id, startedAt]);
    if (taxes.fresh) await tx.query("UPDATE external_mappings SET external_version = NULL WHERE pos_connection_id = $1 AND entity = 'TAX' AND external_version = $2", [c.id, APPLY_TAXES]);
    if (pushed && mapped.soldOut && !await soldOutIsNewer(tx, c.external_location_id, pushed.id)) await applySoldOut(tx, adapter, c, { all: mapped.soldOut, changes: [] }, startedAt);
    const leftOut = mapped.warnings.filter((w) => LEFT_OUT.has(w.code)).length;
    await setNote(tx, c.id, { sync_failed: null, no_tax: saved.noTax || null, no_price: saved.noPrice || null, left_out: leftOut || null });
    await endPosPause(tx, c.store_id, ["POS_STALE"]);
    if (saved.outcome === "REVIEW" && saved.draftHash) {
      await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: c.store_id, effectKey: `pos-menu:${c.id}:${saved.draftHash}`, availableAt: startedAt, payload: { store_id: c.store_id, template: "pos.menu_review", channel: "EMAIL" } });
    }
    deps.logger.info("pos.menu_synced", { connection_id: c.id, outcome: saved.outcome, holds: saved.holds.join(","), no_tax: saved.noTax, no_price: saved.noPrice });
    return saved.outcome;
  });
}
