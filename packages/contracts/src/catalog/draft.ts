// Menu draft editing and publish (specs/02 §5.1, §7, §12; CAT-001, CAT-013, CAT-014).
import { z } from "zod";
import { Uuid } from "../auth/index.ts";
import { MenuCategoryWire, MenuGroupWire, MenuItemWire, MenuOptionWire, MenuWire, StableKey } from "./menuWire.ts";

/**
 * A new entity has no stable key (the server assigns one). Give it a `temp_key` to point at it from later
 * operations in the same patch, e.g. a new item in a new category: `category_key: "tmp:desserts"`.
 */
export const TempKey = z.string().regex(/^tmp:[a-z0-9-]{1,32}$/);
const Sort = MenuItemWire.shape.sort;
const noKeyAndTemp = (o: { stable_key?: string; key?: string; temp_key?: string }) =>
  !(o.temp_key !== undefined && (o.stable_key !== undefined || o.key !== undefined));
const BOTH_KEYS = { message: "Give either an existing key or a temp_key for a new entry, not both" };

export const CategoryInputWire = z.strictObject({
  key: StableKey.optional(), temp_key: TempKey.optional(), name: MenuCategoryWire.shape.name, name_i18n: MenuCategoryWire.shape.name_i18n, sort: Sort.optional(),
  available_windows: MenuCategoryWire.shape.available_windows,
}).refine(noKeyAndTemp, BOTH_KEYS)
  // Equal times would read as "all day" to one person and "never" to another.
  .refine((c) => c.available_windows === null || (c.available_windows.length > 0 && c.available_windows.every((x) => x.from !== x.to)),
    { message: "Give at least one window, each with different start and end times, or null for always", path: ["available_windows"] });

export const ItemInputWire = z.strictObject({
  ...MenuItemWire.omit({ stable_key: true, sort: true }).shape, stable_key: StableKey.optional(), temp_key: TempKey.optional(), sort: Sort.optional(),
}).refine(noKeyAndTemp, BOTH_KEYS);

/** Options are listed in display order; an option without a stable key is new. */
export const OptionInputWire = z.strictObject({
  ...MenuOptionWire.omit({ stable_key: true, sort: true }).shape, stable_key: StableKey.optional(),
});

export const GroupInputWire = z.strictObject({
  ...MenuGroupWire.omit({ stable_key: true, options: true }).shape, stable_key: StableKey.optional(), temp_key: TempKey.optional(), options: z.array(OptionInputWire).max(50),
}).refine(noKeyAndTemp, BOTH_KEYS);

export const DraftOperation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("upsert_category"), category: CategoryInputWire }),
  z.strictObject({ op: z.literal("upsert_item"), item: ItemInputWire }),
  z.strictObject({ op: z.literal("archive_item"), stable_key: StableKey }),
  z.strictObject({ op: z.literal("upsert_group"), group: GroupInputWire }),
  z.strictObject({
    op: z.literal("reorder"), target: z.enum(["categories", "items"]), category_key: StableKey.optional(),
    keys: z.array(StableKey).max(1_000),
  }).refine((o) => (o.target === "items") === (o.category_key !== undefined), {
    message: "category_key is required to reorder items and not allowed for categories", path: ["category_key"],
  }),
]);

export const ContentHashHex = z.string().regex(/^[0-9a-f]{64}$/);

export const DraftPatchRequest = z.strictObject({
  expected_hash: ContentHashHex,
  operations: z.array(DraftOperation).min(1).max(200),
});

/** One validation finding (02 §7). Never carries merchant text: the dashboard maps `code` to copy. */
export const MenuIssueWire = z.strictObject({
  code: z.enum([
    "NO_PRICE", "PRICE_OUT_OF_RANGE", "NO_TAX_CATEGORY", "RESTRICTED_ITEM", "BAD_GROUP_BOUNDS", "DUPLICATE_STABLE_KEY",
    "EMPTY_MENU", "UNSAFE_TEXT", "NESTING_TOO_DEEP", "UNKNOWN_REFERENCE",
    "NO_IMAGE", "NO_DESCRIPTION", "ALLERGENS_MOSTLY_UNKNOWN", "PRICE_JUMP", "LONG_NAME",
  ]),
  stable_key: StableKey.optional(),
  field: z.string().max(200).optional(),
});

export const ValidationReport = z.strictObject({
  errors: z.array(MenuIssueWire).max(5_000),
  warnings: z.array(MenuIssueWire).max(5_000),
});

export const ReviewStatusWire = z.enum(["NONE", "OWNER_REVIEW", "ADMIN_REVIEW", "APPROVED"]);

export const DraftResponse = z.strictObject({
  draft_version_id: Uuid,
  version_no: z.number().int().min(1),
  content_hash: ContentHashHex,
  /** The PUBLISHED version this draft will replace; null before the first publish. */
  base_version_id: Uuid.nullable(),
  review_status: ReviewStatusWire,
  menu: MenuWire,
  changes_count: z.number().int().min(0),
  validation: ValidationReport,
});

export const PublishRequest = z.strictObject({
  draft_version_id: Uuid,
  /** CAT-013: stable keys whose PRICE_JUMP warning the owner confirmed a second time. */
  confirm_price_jumps: z.array(StableKey).max(1_000).default([]),
});

export const PublishResponse = z.strictObject({
  version_id: Uuid,
  version_no: z.number().int().min(1),
  /** false = CAT-014 no-op (draft identical to the live menu) or held for admin review. */
  published: z.boolean(),
  status: z.enum(["PUBLISHED", "IN_REVIEW"]),
});

export type DraftOperation = z.infer<typeof DraftOperation>;
export type DraftPatchRequest = z.infer<typeof DraftPatchRequest>;
export type MenuIssueWire = z.infer<typeof MenuIssueWire>;
export type ValidationReport = z.infer<typeof ValidationReport>;
export type DraftResponse = z.infer<typeof DraftResponse>;
export type PublishRequest = z.infer<typeof PublishRequest>;
export type PublishResponse = z.infer<typeof PublishResponse>;
export type ReviewStatusWire = z.infer<typeof ReviewStatusWire>;
