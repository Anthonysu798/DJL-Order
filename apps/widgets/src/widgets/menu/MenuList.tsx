// Sections as plain words, search and dish rows. A row is one button that opens the dish; sold-out dishes stay listed
// with the reason, and cannot be opened.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { EmptyState } from "../../controls/index.ts";
import type { MenuCategoryModel, MenuItemModel } from "./menuModel.ts";

interface TabsProps {
  readonly categories: readonly MenuCategoryModel[];
  readonly selected: string | null;
  readonly onSelect: (id: string | null) => void;
}

export function CategoryTabs({ categories, selected, onSelect }: TabsProps) {
  const t = useT();
  if (categories.length < 2) return null;
  return (
    <div className="w-tabs">
      <button type="button" className="w-tab" aria-pressed={selected === null} onClick={() => onSelect(null)}>{t("agent.widget.allCategories")}</button>
      {categories.map((c) => (
        <button key={c.id} type="button" className="w-tab" aria-pressed={selected === c.id} onClick={() => onSelect(c.id)}>{c.name}</button>
      ))}
    </div>
  );
}

export function ItemRow({ item, section, onOpen }: { readonly item: MenuItemModel; readonly section?: string; readonly onOpen: (item: MenuItemModel) => void }) {
  const t = useT();
  const locale = useLocale();
  const facts = [
    ...(section ? [section] : []), ...(item.popular ? [t("agent.widget.badge.POPULAR")] : []),
    ...(item.spice > 0 ? [t("agent.widget.spice", { level: item.spice })] : []),
    ...(item.available ? [] : [t(item.unavailableReason === "NOT_SERVED_NOW" ? "agent.widget.notServedNow" : "agent.widget.soldOut")]),
  ];
  return (
    <li>
      <button type="button" className={`w-tap${item.available ? "" : " w-off"}`} data-item-key={item.key} disabled={!item.available} onClick={() => onOpen(item)}>
        <span className="w-stack">
          <span className={item.available ? "w-name" : undefined}>{item.name}</span>
          {item.description && <span className="w-small">{item.description}</span>}
          {facts.length > 0 && <span className="w-small">{facts.join(" · ")}</span>}
        </span>
        <span className="w-num">{formatCents(item.priceCents, locale)}</span>
      </button>
    </li>
  );
}

export function MenuList({ categories, titles, onOpen }: {
  readonly categories: readonly MenuCategoryModel[];
  /** False when one section is chosen: its name is already underlined above. */
  readonly titles: boolean;
  readonly onOpen: (item: MenuItemModel) => void;
}) {
  const t = useT();
  if (categories.length === 0) return <EmptyState>{t("agent.widget.noMatch")}</EmptyState>;
  return (
    <>
      {categories.map((c) => (
        <section key={c.id} className="w-section" aria-label={c.name}>
          {titles && <h3 className="w-section__title">{c.name}</h3>}
          <ul className="w-list">
            {c.items.map((item) => <ItemRow key={item.key} item={item} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </>
  );
}
