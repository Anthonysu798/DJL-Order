// Menu version rows ↔ domain MenuContent (01 §3 catalog tables, specs/02 §2). Runs inside the caller's transaction.
// Category keys are their row ids (menu_categories has no stable key); writes keep them so editor references hold.
import { AppError, isMenuImagePath, menuImageHash } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { Allergen, DietaryTag, ItemTaxCategory, MenuCategory, MenuContent, MenuItem, MenuModifierGroup, NameTranslations, ServiceWindow } from "@maple/domain";
import type { ClientBase } from "pg";
import { assertOwnPhotos } from "./imageStore.ts";
import { cleanMenuText } from "./menuText.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ItemRow {
  stable_key: string; category_id: string; name: string; name_i18n: NameTranslations; description: string | null; price_cents: number; tax_category: ItemTaxCategory;
  image_url: string | null; dietary_tags: DietaryTag[]; allergens_declared: Allergen[] | null; spice_level: number | null;
  max_qty_per_order: number; sort: number; group_keys: string[];
}
interface OptionRow {
  group_id: string; stable_key: string; name: string; name_i18n: NameTranslations; price_delta_cents: number; is_default: boolean;
  allergens_declared: Allergen[] | null; nested_key: string | null; sort: number;
}
interface GroupRow { id: string; stable_key: string; name: string; name_i18n: NameTranslations; min_select: number; max_select: number; max_qty_per_option: number }

/** No translations reads as "not stated", so a copy keeps the hash it had before translations existed. */
const named = (r: { readonly name: string; readonly name_i18n: NameTranslations }) =>
  ({ name: r.name, ...(Object.keys(r.name_i18n).length > 0 ? { nameI18n: r.name_i18n } : {}) });

async function readGroups(tx: ClientBase, versionId: string): Promise<MenuModifierGroup[]> {
  const groups = await tx.query<GroupRow>(
    `SELECT id, stable_key, name, name_i18n, min_select, max_select, max_qty_per_option FROM modifier_groups
     WHERE menu_version_id = $1 ORDER BY stable_key`, [versionId]);
  // Cents columns are bigint; the DB CHECKs bound them (±10,000 / 100,000), so ::int is exact.
  const options = await tx.query<OptionRow>(
    `SELECT o.group_id, o.stable_key, o.name, o.name_i18n, o.price_delta_cents::int AS price_delta_cents, o.is_default, o.allergens_declared,
            ng.stable_key AS nested_key, o.sort
     FROM modifier_options o JOIN modifier_groups g ON g.id = o.group_id LEFT JOIN modifier_groups ng ON ng.id = o.nested_group_id
     WHERE g.menu_version_id = $1 ORDER BY o.sort, o.stable_key`, [versionId]);
  return groups.rows.map((g) => ({
    stableKey: g.stable_key, ...named(g), minSelect: g.min_select, maxSelect: g.max_select, maxQtyPerOption: g.max_qty_per_option,
    options: options.rows.filter((o) => o.group_id === g.id).map((o) => ({
      stableKey: o.stable_key, ...named(o), priceDeltaCents: o.price_delta_cents, isDefault: o.is_default,
      allergens: o.allergens_declared, nestedGroupKey: o.nested_key, sort: o.sort,
    })),
  }));
}

export async function readMenuContent(tx: ClientBase, versionId: string): Promise<MenuContent> {
  const cats = await tx.query<{ id: string; name: string; name_i18n: NameTranslations; sort: number; available_windows: ServiceWindow[] | null }>(
    "SELECT id, name, name_i18n, sort, available_windows FROM menu_categories WHERE menu_version_id = $1 ORDER BY sort, id", [versionId]);
  const items = await tx.query<ItemRow>(
    `SELECT i.stable_key, i.category_id, i.name, i.name_i18n, i.description, i.price_cents::int AS price_cents, i.tax_category, i.image_url,
            i.dietary_tags, i.allergens_declared, i.spice_level, i.max_qty_per_order, i.sort,
            coalesce(array_agg(g.stable_key ORDER BY img.sort) FILTER (WHERE g.id IS NOT NULL), '{}') AS group_keys
     FROM menu_items i LEFT JOIN item_modifier_groups img ON img.item_id = i.id LEFT JOIN modifier_groups g ON g.id = img.group_id
     WHERE i.menu_version_id = $1 GROUP BY i.id ORDER BY i.sort, i.stable_key`, [versionId]);
  const categories: MenuCategory[] = cats.rows.map((c) => ({ key: c.id, ...named(c), sort: c.sort, availableWindows: c.available_windows }));
  const itemList: MenuItem[] = items.rows.map((i) => ({
    stableKey: i.stable_key, categoryKey: i.category_id, ...named(i), description: i.description, priceCents: i.price_cents,
    taxCategory: i.tax_category, imageUrl: i.image_url, dietaryTags: i.dietary_tags, allergens: i.allergens_declared,
    spiceLevel: i.spice_level, maxQtyPerOrder: i.max_qty_per_order, groupKeys: i.group_keys, sort: i.sort,
  }));
  return { categories, items: itemList, groups: await readGroups(tx, versionId) };
}

/** Deletes every child row of a version, children first. The 0012 trigger refuses this for non-DRAFT versions. */
export async function deleteMenuRows(tx: ClientBase, versionId: string): Promise<void> {
  await tx.query("DELETE FROM item_modifier_groups WHERE item_id IN (SELECT id FROM menu_items WHERE menu_version_id = $1)", [versionId]);
  await tx.query("DELETE FROM modifier_options WHERE group_id IN (SELECT id FROM modifier_groups WHERE menu_version_id = $1)", [versionId]);
  await tx.query("DELETE FROM menu_items WHERE menu_version_id = $1", [versionId]);
  await tx.query("DELETE FROM modifier_groups WHERE menu_version_id = $1", [versionId]);
  await tx.query("DELETE FROM menu_categories WHERE menu_version_id = $1", [versionId]);
}

function need<T>(map: ReadonlyMap<string, T>, key: string, what: string): T {
  const v = map.get(key);
  if (v === undefined) throw new AppError("MENU_INVALID", `Menu refers to a ${what} that is not in this version`, { key });
  return v;
}

async function insertGroups(tx: ClientBase, versionId: string, groups: readonly MenuModifierGroup[], newId: () => string): Promise<Map<string, string>> {
  const ids = new Map(groups.map((g) => [g.stableKey, newId()]));
  const groupRows = groups.map((g) => ({
    id: ids.get(g.stableKey), stable_key: g.stableKey, name: g.name, name_i18n: g.nameI18n ?? {}, min_select: g.minSelect, max_select: g.maxSelect, max_qty_per_option: g.maxQtyPerOption,
  }));
  await tx.query(
    `INSERT INTO modifier_groups (id, menu_version_id, stable_key, name, name_i18n, min_select, max_select, max_qty_per_option)
     SELECT r.id, $1, r.stable_key, r.name, r.name_i18n, r.min_select, r.max_select, r.max_qty_per_option
     FROM jsonb_to_recordset($2::jsonb) AS r(id uuid, stable_key text, name text, name_i18n jsonb, min_select smallint, max_select smallint, max_qty_per_option smallint)`,
    [versionId, JSON.stringify(groupRows)]);
  const optionRows = groups.flatMap((g) => g.options.map((o) => ({
    id: newId(), group_id: ids.get(g.stableKey), stable_key: o.stableKey, name: o.name, name_i18n: o.nameI18n ?? {}, price_delta_cents: o.priceDeltaCents,
    is_default: o.isDefault, allergens: o.allergens, nested_group_id: o.nestedGroupKey === null ? null : need(ids, o.nestedGroupKey, "modifier group"),
    sort: o.sort,
  })));
  await tx.query(
    `INSERT INTO modifier_options (id, group_id, stable_key, name, name_i18n, price_delta_cents, is_default, allergens_declared, nested_group_id, sort)
     SELECT r.id, r.group_id, r.stable_key, r.name, r.name_i18n, r.price_delta_cents, r.is_default,
            CASE WHEN r.allergens IS NULL OR jsonb_typeof(r.allergens) = 'null' THEN NULL
                 ELSE ARRAY(SELECT jsonb_array_elements_text(r.allergens)) END, r.nested_group_id, r.sort
     FROM jsonb_to_recordset($1::jsonb) AS r(id uuid, group_id uuid, stable_key text, name text, name_i18n jsonb, price_delta_cents bigint,
       is_default boolean, allergens jsonb, nested_group_id uuid, sort smallint)`,
    [JSON.stringify(optionRows)]);
  return ids;
}

type Extras = Map<string, { popular_rank: number | null; calories: number | null; image_rights: string | null; name_i18n: unknown }>;

async function insertItems(tx: ClientBase, versionId: string, content: MenuContent, groupIds: Map<string, string>, extras: Extras, newId: () => string): Promise<void> {
  const catIds = new Map(content.categories.map((c) => [c.key, c.key]));
  const rows = content.items.map((i) => {
    const x = extras.get(i.stableKey);
    return {
      id: newId(), category_id: need(catIds, i.categoryKey, "category"), stable_key: i.stableKey, name: i.name, description: i.description,
      price_cents: i.priceCents, tax_category: i.taxCategory, image_url: i.imageUrl, dietary_tags: i.dietaryTags, allergens: i.allergens,
      allergen_source: i.allergens === null ? "NONE" : "MERCHANT", spice_level: i.spiceLevel, max_qty_per_order: i.maxQtyPerOrder,
      sort: i.sort, popular_rank: x?.popular_rank ?? null, calories: x?.calories ?? null, image_rights: i.imageUrl === null ? null : isMenuImagePath(i.imageUrl) ? "MERCHANT_OWNED" : x?.image_rights ?? null, // CAT-016: uploaded here by the restaurant
      name_i18n: i.nameI18n ?? x?.name_i18n ?? {}, groups: [...new Set(i.groupKeys)].map((k) => need(groupIds, k, "modifier group")),
    };
  });
  await tx.query(
    `INSERT INTO menu_items (id, menu_version_id, category_id, stable_key, name, name_i18n, description, price_cents, tax_category, image_url,
       image_rights, dietary_tags, allergens_declared, allergen_source, spice_level, max_qty_per_order, sort, popular_rank, calories)
     SELECT r.id, $1, r.category_id, r.stable_key, r.name, r.name_i18n, r.description, r.price_cents, r.tax_category, r.image_url, r.image_rights,
            ARRAY(SELECT jsonb_array_elements_text(r.dietary_tags)),
            CASE WHEN jsonb_typeof(r.allergens) = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(r.allergens)) END,
            r.allergen_source, r.spice_level, r.max_qty_per_order, r.sort, r.popular_rank, r.calories
     FROM jsonb_to_recordset($2::jsonb) AS r(id uuid, category_id uuid, stable_key text, name text, name_i18n jsonb, description text,
       price_cents bigint, tax_category text, image_url text, image_rights text, dietary_tags jsonb, allergens jsonb, allergen_source text,
       spice_level smallint, max_qty_per_order smallint, sort smallint, popular_rank smallint, calories int)`,
    [versionId, JSON.stringify(rows)]);
  const links = rows.flatMap((r) => r.groups.map((groupId, s) => ({ item_id: r.id, group_id: groupId, sort: s + 1 })));
  await tx.query(
    `INSERT INTO item_modifier_groups (item_id, group_id, sort)
     SELECT r.item_id, r.group_id, r.sort FROM jsonb_to_recordset($1::jsonb) AS r(item_id uuid, group_id uuid, sort smallint)`,
    [JSON.stringify(links)]);
}

/**
 * Replaces all children of a DRAFT with `content` (text cleaned per 02 §8 first) and returns the content as stored.
 * Item fields the editor does not carry (popular rank, calories, photo rights) and translations it doesn't state are kept from
 * `carryFrom` by stable key. Category keys that are UUIDs are reused as row ids.
 */
export interface WriteOptions {
  /** Version whose item extras are kept (default: the version being rewritten). */
  readonly carryFrom?: string | null;
  /** Clock time for the uuidv7 row ids. */
  readonly now?: Date;
}

export async function writeMenuContent(tx: ClientBase, versionId: string, content: MenuContent, options: WriteOptions = {}): Promise<MenuContent> {
  const carryFrom = options.carryFrom === undefined ? versionId : options.carryFrom;
  const stored = cleanMenuText(content);
  await assertOwnPhotos(tx, versionId, stored.items.flatMap((i) => (i.imageUrl === null ? [] : menuImageHash(i.imageUrl) ?? [])));
  const extras: Extras = new Map();
  if (carryFrom !== null) {
    const { rows } = await tx.query<{ stable_key: string; popular_rank: number | null; calories: number | null; image_rights: string | null; name_i18n: unknown }>(
      "SELECT stable_key, popular_rank, calories, image_rights, name_i18n FROM menu_items WHERE menu_version_id = $1", [carryFrom]);
    for (const r of rows) extras.set(r.stable_key, r);
  }
  for (const c of stored.categories) {
    if (!UUID.test(c.key)) throw new AppError("MENU_INVALID", "Category keys must be server-assigned ids", { key: c.key });
  }
  const newId = () => uuidv7(options.now?.getTime());
  await deleteMenuRows(tx, versionId);
  await tx.query(
    `INSERT INTO menu_categories (id, menu_version_id, name, name_i18n, sort, available_windows)
     SELECT r.id, $1, r.name, r.name_i18n, r.sort, NULLIF(r.available_windows, 'null'::jsonb) FROM jsonb_to_recordset($2::jsonb) AS r(id uuid, name text, name_i18n jsonb, sort smallint, available_windows jsonb)`,
    [versionId, JSON.stringify(stored.categories.map((c) => ({ id: c.key, name: c.name, name_i18n: c.nameI18n ?? {}, sort: c.sort, available_windows: c.availableWindows })))]);
  const groupIds = await insertGroups(tx, versionId, stored.groups, newId);
  await insertItems(tx, versionId, stored, groupIds, extras, newId);
  return stored;
}
