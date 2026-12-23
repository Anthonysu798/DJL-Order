// Items of the selected category: name, price, sold-out state and whether publishing is blocked by this item.
"use client";
import type { AvailabilityEntry, MenuItemWire, MenuWire } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AddIcon, AlertIcon, Button, cx, EmptyState, Icon, MenuIcon, SearchIcon } from "@maple/ui";
import { useMemo, useState } from "react";
import { SoldOutControl } from "./SoldOutControl.tsx";
import type { SoldOutUntil } from "./useMenuDraft.ts";

interface Props {
  readonly menu: MenuWire;
  /** Items with blocking validation errors. */
  readonly blocked: ReadonlySet<string>;
  readonly category: string | null;
  readonly selected: string | null;
  readonly soldOut: readonly AvailabilityEntry[];
  readonly liveKeys: ReadonlySet<string>;
  readonly timeZone: string;
  readonly canEdit: boolean;
  readonly pending: boolean;
  readonly onSelect: (key: string) => void;
  readonly onAdd: () => void;
  readonly onSoldOut: (key: string, until: SoldOutUntil) => void;
}

export function ItemList(p: Props) {
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const items = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale);
    return [...p.menu.items]
      .filter((i) => (p.category === null || i.category_key === p.category) && (!q || i.name.toLocaleLowerCase(locale).includes(q)))
      .sort((a, b) => a.sort - b.sort);
  }, [p.menu.items, p.category, query, locale]);

  return (
    <section aria-label={t("menu.items.label")} className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center gap-2">
        <label className="relative flex min-w-0 flex-1 items-center">
          <Icon icon={SearchIcon} size={17} className="pointer-events-none absolute left-4 text-ink-subtle" />
          <span className="sr-only">{t("menu.items.search")}</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("menu.items.search")}
            className="min-h-12 w-full rounded-full border border-field bg-surface pr-4 pl-11 text-[15px] text-ink placeholder:text-ink-subtle focus-visible:border-ink focus-visible:outline-none" />
        </label>
        {p.canEdit ? <Button variant="secondary" icon={AddIcon} onClick={p.onAdd}>{t("menu.actions.addItem")}</Button> : null}
      </div>
      {items.length === 0 ? (
        <div className="m-card px-5"><EmptyState compact icon={MenuIcon} title={query ? t("menu.items.noMatch", { query }) : t("menu.items.empty")} /></div>
      ) : (
        <ul className="m-card flex flex-col gap-1 p-2">
          {items.map((i) => <Row key={i.stable_key} item={i} p={p} needsFix={p.blocked.has(i.stable_key)} price={i.price_cents === null ? "—" : formatCents(i.price_cents, locale)} />)}
        </ul>
      )}
    </section>
  );
}

/** One line of the menu, as printed: name, dots, price. The row opens the item; sold-out items stay, struck through. */
function Row({ item, p, needsFix, price }: { readonly item: MenuItemWire; readonly p: Props; readonly needsFix: boolean; readonly price: string }) {
  const t = useT();
  const active = p.selected === item.stable_key;
  const entry = p.soldOut.find((e) => e.kind === "ITEM" && e.stable_key === item.stable_key);
  return (
    <li className={cx("relative flex min-h-16 items-center gap-4 rounded-[18px] px-4 py-2 transition-[background-color,transform] duration-200 ease-[var(--ease-out)] has-[button:active]:scale-[0.99]", active ? "bg-accent-wash" : "hover:bg-sunken")}>
      <button type="button" onClick={() => p.onSelect(item.stable_key)} aria-current={active ? "true" : undefined}
        className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-sm text-left after:absolute after:inset-0 after:rounded-[18px]">
        <span className="flex w-full items-baseline gap-2">
          <span className={cx("m-leader text-base font-medium break-words", entry ? "text-ink-subtle line-through decoration-danger decoration-2" : "text-ink")}>{item.name}</span>
          <span className={cx("m-tnum shrink-0", entry ? "text-ink-subtle" : "text-ink")}>{price}</span>
        </span>
        {item.description ? <span className="line-clamp-1 text-sm text-ink-subtle">{item.description}</span> : null}
        {needsFix ? <span className="inline-flex items-center gap-1 text-[13px] text-danger"><Icon icon={AlertIcon} size={14} />{t("menu.items.needsFix")}</span> : null}
      </button>
      {p.liveKeys.has(item.stable_key) ? (
        <div className="relative z-[1] flex shrink-0 justify-end sm:w-32">
          <SoldOutControl name={item.name} entry={entry} timeZone={p.timeZone} disabled={p.pending} onChange={(until) => p.onSoldOut(item.stable_key, until)} />
        </div>
      ) : null}
    </li>
  );
}
