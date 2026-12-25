// What a till's tax means here (specs/02 §9, §10.3). We never guess it from a rate: the owner says it once per tax, and once
// for dishes without one. Kept in external_mappings: our category ↔ their tax id.
import type { PosTax } from "@maple/adapters";
import { AppError, PosTaxCategory, type PosTaxChoices, type PosTaxesView } from "@maple/contracts";
import type { MerchantActor } from "../access/index.ts";
import { requireRecentAuth, requireRole } from "../access/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { askSquare } from "./bindLocation.ts";
import { auditPos, lockConnection, toRef, type ConnectionRow } from "./connectionRows.ts";
import { linkOfStore, ownStore } from "./ownStore.ts";
import type { PosDeps } from "./posDeps.ts";
import { lastPushedMenu } from "./pushedMenu.ts";

/** The "tax id" of dishes without a tax. */
export const UNTAXED = "-";
/** `external_version` of an answer the next sync must also give to dishes we already know. */
export const APPLY_TAXES = "APPLY";

async function activeLink(deps: PosDeps, actor: MerchantActor, storeId: string): Promise<ConnectionRow> {
  const c = await inSystemTx(deps.pool, async (tx) => { await ownStore(tx, actor, storeId); return linkOfStore(tx, storeId); });
  if (!c || c.status === "PENDING") throw new AppError("INVALID_TRANSITION", "No till is connected", { reason: "NOT_LINKED" });
  return c;
}

/** Square is asked; from Deliverect we know the taxes of the last menu it sent. */
async function taxesAt(deps: PosDeps, c: ConnectionRow): Promise<readonly PosTax[]> {
  const adapter = deps.posAdapter(c.provider);
  if (!adapter) throw new AppError("PROVIDER_UNAVAILABLE", "This till can't be reached right now", { reason: "NOT_SET_UP" });
  if (adapter.pushedTaxes) return adapter.pushedTaxes((await lastPushedMenu(deps.pool, c.external_location_id))?.menus ?? []);
  const token = await deps.posToken(c.credentials_secret_ref, c.provider, c.store_id);
  if (token === null) throw new AppError("INVALID_TRANSITION", "The till is no longer connected. Connect it again.", { reason: "NOT_LINKED" });
  return askSquare(() => adapter.listTaxes(toRef(c, token)));
}

export async function getPosTaxes(deps: PosDeps, actor: MerchantActor, storeId: string): Promise<PosTaxesView> {
  requireRole(actor, storeId, "MANAGER");
  const c = await activeLink(deps, actor, storeId);
  const taxes = await taxesAt(deps, c);
  const { rows } = await deps.pool.query<{ tax: string; key: string }>("SELECT external_id AS tax, stable_key AS key FROM external_mappings WHERE pos_connection_id = $1 AND entity = 'TAX'", [c.id]);
  const answer = new Map(rows.map((r) => [r.tax, PosTaxCategory.options.find((o) => o === r.key) ?? null]));
  return {
    taxes: taxes.slice(0, 50).map((t) => ({ tax_id: t.id, name: t.name, percentage: t.percentage, category: answer.get(t.id) ?? null })),
    untaxed: answer.get(UNTAXED) ?? null,
  };
}

export async function setPosTaxes(deps: PosDeps, actor: MerchantActor, storeId: string, body: PosTaxChoices, recentAuthAt: Date | null): Promise<void> {
  requireRole(actor, storeId, "MANAGER");
  requireRecentAuth(recentAuthAt, deps.clock.now()); // it decides what tax every customer pays
  const c = await activeLink(deps, actor, storeId);
  const known = new Set((await taxesAt(deps, c)).map((t) => t.id));
  if (body.taxes.some((t) => !known.has(t.tax_id))) throw new AppError("REVISION_CONFLICT", "The taxes changed at the till. Reload.");
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    const l = await lockConnection(tx, c.id);
    if (!l || l.status === "REVOKED" || l.status === "PENDING") throw new AppError("INVALID_TRANSITION", "No till is connected", { reason: "NOT_LINKED" });
    for (const t of [...body.taxes, ...(body.untaxed ? [{ tax_id: UNTAXED, category: body.untaxed }] : [])]) {
      await tx.query(
        `INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id, external_version) VALUES ($1, 'TAX', $2, $3, $4)
         ON CONFLICT (pos_connection_id, entity, external_id) DO UPDATE SET stable_key = EXCLUDED.stable_key, external_version = EXCLUDED.external_version
         WHERE external_mappings.stable_key <> EXCLUDED.stable_key`, [c.id, t.category, t.tax_id, APPLY_TAXES]);
    }
    await tx.query("UPDATE pos_connections SET last_catalog_sync_at = NULL WHERE id = $1", [c.id]); // read the menu again now
    await auditPos(tx, { action: "pos.taxes", storeId, userId: actor.userId, connectionId: c.id, after: { taxes: body.taxes.map((t) => `${t.tax_id}=${t.category}`).slice(0, 50), untaxed: body.untaxed }, now });
  });
}
