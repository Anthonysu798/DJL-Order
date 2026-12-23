// Write-time cleanup of merchant menu text (specs/02 §8 steps 1–3): Unicode, markup, URLs, length caps.
// Screening verdicts are not enforced here: validation reports them (UNSAFE_TEXT) and publish blocks or holds them.
import { screenMerchantText, type MenuContent, type MerchantTextField, type NameTranslations } from "@maple/domain";

const CAP = 120;

function cleanName(field: MerchantTextField, text: string): string {
  const r = screenMerchantText(field, text);
  // A BLOCKed name may clean down to nothing (or be refused unread when huge). Keep a capped copy so the draft can
  // be saved and shown; validation flags it and publish refuses it. Drafts are never public (0009 RLS).
  if (r.text.length > 0) return r.text;
  return Array.from(text).slice(0, CAP).join("").trim() || "?";
}

function cleanDescription(text: string | null): string | null {
  if (text === null) return null;
  const cleaned = screenMerchantText("ITEM_DESCRIPTION", text).text.trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Undefined stays undefined: it means "this source says nothing about translations", not "there are none". */
function cleanTranslations(field: MerchantTextField, names: NameTranslations | undefined): { readonly nameI18n?: NameTranslations } {
  if (names === undefined) return {};
  const kept = Object.entries(names).filter(([, text]) => text.trim() !== "").map(([locale, text]) => [locale, cleanName(field, text)] as const);
  return { nameI18n: Object.fromEntries(kept) };
}

/** The menu exactly as it will be stored; hash this result, not the input. */
export function cleanMenuText(content: MenuContent): MenuContent {
  return {
    categories: content.categories.map((c) => ({ ...c, name: cleanName("CATEGORY_NAME", c.name), ...cleanTranslations("CATEGORY_NAME", c.nameI18n) })),
    items: content.items.map((i) => ({ ...i, name: cleanName("ITEM_NAME", i.name), ...cleanTranslations("ITEM_NAME", i.nameI18n), description: cleanDescription(i.description) })),
    groups: content.groups.map((g) => ({
      ...g,
      name: cleanName("OPTION_NAME", g.name),
      ...cleanTranslations("OPTION_NAME", g.nameI18n),
      options: g.options.map((o) => ({ ...o, name: cleanName("OPTION_NAME", o.name), ...cleanTranslations("OPTION_NAME", o.nameI18n) })),
    })),
  };
}
