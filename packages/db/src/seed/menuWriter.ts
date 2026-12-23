// Writes a seed menu as a DRAFT, fills it, then publishes it (0012 guards forbid filling a published version).
// Deterministic ids from `idBase` keep `pnpm db:seed` idempotent. Dev/test data only.
import { createHash } from "node:crypto";
import type { ClientBase } from "pg";
import { seedId } from "./seedIds.ts";

export interface SeedOption { key: string; name: string; delta?: number; isDefault?: boolean; nested?: string }
export interface SeedGroup { key: string; name: string; min: number; max: number; maxPerOption?: number; options: SeedOption[] }
export interface SeedItem {
  key: string; name: string; cents: number; description?: string; tax?: string; groups?: string[];
  allergens?: string[] | null; dietary?: string[]; spice?: number; popular?: number;
}
export interface SeedCategory { key: string; name: string; windows?: Array<{ days: number[]; from: string; to: string }>; items: SeedItem[] }
export interface SeedMenu { groups: SeedGroup[]; categories: SeedCategory[] }

interface Ids { next(): string }
const counter = (base: number): Ids => { let n = base; return { next: () => seedId(n++) }; };

/** Returns false when the version already exists (published menus are immutable; nothing to do). */
export async function writeSeedMenu(c: ClientBase, storeId: string, versionId: string, idBase: number, menu: SeedMenu): Promise<boolean> {
  const hash = createHash("sha256").update(JSON.stringify(menu)).digest();
  const inserted = await c.query(
    `INSERT INTO menu_versions (id, store_id, version_no, source, status, content_hash, review_status)
     VALUES ($1, $2, 1, 'MANUAL', 'DRAFT', $3, 'APPROVED') ON CONFLICT (id) DO NOTHING`, [versionId, storeId, hash]);
  if (inserted.rowCount === 0) return false;
  const ids = counter(idBase);
  const groupIds = await writeGroups(c, versionId, ids, menu.groups);
  let itemSort = 0;
  for (const [ci, cat] of menu.categories.entries()) {
    const catId = ids.next();
    await c.query("INSERT INTO menu_categories (id, menu_version_id, name, sort, available_windows) VALUES ($1, $2, $3, $4, $5)",
      [catId, versionId, cat.name, ci + 1, cat.windows ? JSON.stringify(cat.windows) : null]);
    for (const item of cat.items) await writeItem(c, versionId, catId, ids, item, ++itemSort, groupIds);
  }
  await c.query("UPDATE menu_versions SET status = 'PUBLISHED', published_at = now() WHERE id = $1", [versionId]);
  return true;
}

async function writeGroups(c: ClientBase, versionId: string, ids: Ids, groups: SeedGroup[]): Promise<Map<string, string>> {
  const byKey = new Map<string, string>();
  for (const g of groups) byKey.set(g.key, ids.next());
  for (const g of groups) {
    await c.query(
      `INSERT INTO modifier_groups (id, menu_version_id, stable_key, name, min_select, max_select, max_qty_per_option)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`, [byKey.get(g.key), versionId, g.key, g.name, g.min, g.max, g.maxPerOption ?? 1]);
  }
  for (const g of groups) {
    for (const [i, o] of g.options.entries()) {
      await c.query(
        `INSERT INTO modifier_options (id, group_id, stable_key, name, price_delta_cents, is_default, nested_group_id, sort)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [ids.next(), byKey.get(g.key), o.key, o.name, o.delta ?? 0, o.isDefault ?? false, o.nested ? byKey.get(o.nested) : null, i + 1]);
    }
  }
  return byKey;
}

async function writeItem(c: ClientBase, versionId: string, catId: string, ids: Ids, item: SeedItem, sort: number, groups: Map<string, string>): Promise<void> {
  const itemId = ids.next();
  await c.query(
    `INSERT INTO menu_items (id, menu_version_id, category_id, stable_key, name, description, price_cents, tax_category,
       allergens_declared, allergen_source, dietary_tags, spice_level, popular_rank, sort)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [itemId, versionId, catId, item.key, item.name, item.description ?? null, item.cents, item.tax ?? "PREPARED_FOOD",
      item.allergens ?? null, item.allergens ? "MERCHANT" : "NONE", item.dietary ?? [], item.spice ?? null, item.popular ?? null, sort]);
  for (const [s, key] of (item.groups ?? []).entries()) {
    await c.query("INSERT INTO item_modifier_groups (item_id, group_id, sort) VALUES ($1, $2, $3)", [itemId, groups.get(key), s + 1]);
  }
}
