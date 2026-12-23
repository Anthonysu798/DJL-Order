// Under the category list: the option group library and changing the order. Each opens beside the menu, not on a new page.
"use client";
import type { AvailabilityEntry, DraftOperation, MenuWire } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { Banner, Button, Sheet } from "@maple/ui";
import { useState } from "react";
import { CategoryEditor } from "./CategoryEditor.tsx";
import { OptionGroupEditor } from "./OptionGroupEditor.tsx";
import { OptionGroupList } from "./OptionGroupList.tsx";
import { entriesToOrder, OrderEditor } from "./OrderEditor.tsx";
import type { SoldOutUntil } from "./useMenuDraft.ts";

type Open = { readonly kind: "library" } | { readonly kind: "group"; readonly key: string | null } | { readonly kind: "order" } | { readonly kind: "category" };

interface Props {
  readonly menu: MenuWire;
  readonly category: string | null;
  readonly canEdit: boolean;
  readonly pending: boolean;
  readonly notice: { readonly tone: "danger" | "info"; readonly key: MessageKey } | null;
  readonly liveKeys: ReadonlySet<string>;
  readonly soldOut: readonly AvailabilityEntry[];
  readonly timeZone: string;
  readonly onSave: (ops: DraftOperation[]) => Promise<boolean>;
  readonly onSoldOut: (key: string, until: SoldOutUntil) => void;
  readonly onImport: () => void;
}

export function MenuTools(p: Props) {
  // With a single category there is nothing to order but its items, so "All items" means that one.
  const [only, second] = p.menu.categories;
  const category = p.category ?? (only && !second ? only.key : null);
  const t = useT();
  const [open, setOpen] = useState<Open | null>(null);
  const group = open?.kind === "group" ? p.menu.groups.find((g) => g.stable_key === open.key) ?? null : null;
  const current = p.menu.categories.find((c) => c.key === category) ?? null;
  const orderLabel = t(category === null ? "menu.order.categories" : "menu.order.items");
  const title = open?.kind === "order" ? orderLabel : open?.kind === "category" ? current?.name ?? t("menu.categories.edit") : open?.kind === "group" ? group?.name ?? t("menu.library.add") : t("menu.library.title");
  const library = () => setOpen({ kind: "library" });
  return (
    <div className="-mx-3 flex flex-wrap gap-x-1 border-t border-line pt-2 lg:flex-col">
      <Button variant="ghost" size="sm" className="justify-start" onClick={library}>{t("menu.library.open", { quantity: p.menu.groups.length })}</Button>
      {p.canEdit && current
        ? <Button variant="ghost" size="sm" className="justify-start" onClick={() => setOpen({ kind: "category" })}>{t("menu.categories.edit")}</Button> : null}
      {p.canEdit && entriesToOrder(p.menu, category).length > 1
        ? <Button variant="ghost" size="sm" className="justify-start" onClick={() => setOpen({ kind: "order" })}>{orderLabel}</Button> : null}
      {p.canEdit ? <Button variant="ghost" size="sm" className="justify-start" onClick={p.onImport}>{t("menu.csv.open")}</Button> : null}
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)} closeLabel={t("common.actions.close")} title={title}
        description={open?.kind === "library" ? t("menu.library.body") : undefined}>
        <div className="flex flex-col gap-4">
          {p.notice ? <Banner tone={p.notice.tone}>{t(p.notice.key)}</Banner> : null}
          {open?.kind === "library" ? (
            <OptionGroupList menu={p.menu} liveKeys={p.liveKeys} soldOut={p.soldOut} timeZone={p.timeZone} pending={p.pending}
              onEdit={p.canEdit ? (key) => setOpen({ kind: "group", key }) : undefined} onSoldOut={p.onSoldOut} />
          ) : null}
          {open?.kind === "group" ? <OptionGroupEditor key={open.key ?? "new"} group={group} pending={p.pending} onSave={p.onSave} onDone={library} /> : null}
          {open?.kind === "category" && current ? <CategoryEditor key={current.key} category={current} pending={p.pending} onSave={p.onSave} onDone={() => setOpen(null)} /> : null}
          {open?.kind === "order" ? <OrderEditor menu={p.menu} category={category} pending={p.pending} onSave={p.onSave} onDone={() => setOpen(null)} /> : null}
        </div>
      </Sheet>
    </div>
  );
}
