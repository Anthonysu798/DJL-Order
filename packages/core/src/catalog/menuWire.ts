// Domain menu values → snake_case wire shapes (contracts/catalog). Pure mapping, no rules.
import type { MenuIssueWire, MenuWire, ValidationReport } from "@maple/contracts";
import type { MenuContent, MenuIssue, MenuValidation, NameTranslations } from "@maple/domain";

const hasTranslations = (n: { readonly nameI18n?: NameTranslations | undefined }): boolean => Object.keys(n.nameI18n ?? {}).length > 0;
/** The wire field, left out when there is nothing in it. */
export const names = (n: { readonly nameI18n?: NameTranslations | undefined }) => (hasTranslations(n) ? { name_i18n: { ...n.nameI18n } } : {});

export function contentToWire(content: MenuContent): MenuWire {
  return {
    categories: content.categories.map((c) => ({
      key: c.key, name: c.name, ...names(c), sort: c.sort,
      available_windows: c.availableWindows?.map((w) => ({ days: [...w.days], from: w.from, to: w.to })) ?? null,
    })),
    items: content.items.map((i) => ({
      stable_key: i.stableKey, category_key: i.categoryKey, name: i.name, ...names(i), description: i.description, price_cents: i.priceCents,
      tax_category: i.taxCategory, image_url: i.imageUrl, dietary_tags: [...i.dietaryTags], allergens: i.allergens ? [...i.allergens] : null,
      spice_level: i.spiceLevel, max_qty_per_order: i.maxQtyPerOrder, group_keys: [...i.groupKeys], sort: i.sort,
    })),
    groups: content.groups.map((g) => ({
      stable_key: g.stableKey, name: g.name, ...names(g), min_select: g.minSelect, max_select: g.maxSelect, max_qty_per_option: g.maxQtyPerOption,
      options: g.options.map((o) => ({
        stable_key: o.stableKey, name: o.name, ...names(o), price_delta_cents: o.priceDeltaCents, is_default: o.isDefault,
        allergens: o.allergens ? [...o.allergens] : null, nested_group_key: o.nestedGroupKey, sort: o.sort,
      })),
    })),
  };
}

/** camelCase → snake_case outside [brackets] (bracketed parts are stable keys and keep their case). */
function snakeField(field: string): string {
  return field.split(/(\[[^\]]*\])/).map((part) => (part.startsWith("[") ? part : part.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`))).join("");
}

export function issueToWire(issue: MenuIssue): MenuIssueWire {
  return {
    code: issue.code,
    ...(issue.stableKey === undefined ? {} : { stable_key: issue.stableKey }),
    ...(issue.field === undefined ? {} : { field: snakeField(issue.field) }),
  };
}

/** Developer messages stay server-side; the wire carries codes, keys and field paths only (no merchant text). */
export function reportToWire(v: MenuValidation): ValidationReport {
  return { errors: v.errors.map(issueToWire), warnings: v.warnings.map(issueToWire) };
}
