// Category chips, search and item rows. A row is one button that opens the item sheet; sold-out items stay listed,
// struck through (DESIGN.md menu tile rule), and cannot be opened for adding.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { EmptyState } from "../../controls/index.ts";
import type { MenuCategoryModel, MenuItemModel } from "./menuModel.ts";

interface ChipsProps {
  readonly categories: readonly MenuCategoryModel[];
  readonly selected: string | null;
  readonly onSelect: (id: string | null) => void;
}

export function CategoryChips({ categories, selected, onSelect }: ChipsProps) {
  const t = useT();
  if (categories.length < 2) return null;
  return (
    <div className="w-chips">
      <button type="button" className="w-chip" aria-pressed={selected === null} onClick={() => onSelect(null)}>{t("agent.widget.allCategories")}</button>
      {categories.map((c) => (
        <button key={c.id} type="button" className="w-chip" aria-pressed={selected === c.id} onClick={() => onSelect(c.id)}>{c.name}</button>
      ))}
    </div>
  );
}

function ItemRow({ item, onOpen }: { readonly item: MenuItemModel; readonly onOpen: (item: MenuItemModel) => void }) {
  const t = useT();
  const locale = useLocale();
  const reason = item.unavailableReason === "NOT_SERVED_NOW" ? t("agent.widget.notServedNow") : t("agent.widget.soldOut");
  return (
    <li className={item.available ? undefined : "w-soldout"}>
      <button type="button" className="w-row" data-item-key={item.key} disabled={!item.available} onClick={() => onOpen(item)}>
        <span className="w-row__main">
          <span className="w-row__name">{item.name}</span>
          {item.description && <span className="w-row__desc">{item.description}</span>}
          {!item.available && <span className="w-meta">{reason}</span>}
        </span>
        <span className="w-price">{formatCents(item.priceCents, locale)}</span>
      </button>
    </li>
  );
}

export function MenuList({ categories, onOpen }: { readonly categories: readonly MenuCategoryModel[]; readonly onOpen: (item: MenuItemModel) => void }) {
  const t = useT();
  if (categories.length === 0) return <EmptyState>{t("agent.widget.noMatch")}</EmptyState>;
  return (
    <div className="w-stack">
      {categories.map((c) => (
        <section key={c.id} aria-labelledby={`w-cat-${c.id}`}>
          <h3 id={`w-cat-${c.id}`} className="w-section-title">{c.name}</h3>
          <ul className="w-list">
            {c.items.map((item) => <ItemRow key={item.key} item={item} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
