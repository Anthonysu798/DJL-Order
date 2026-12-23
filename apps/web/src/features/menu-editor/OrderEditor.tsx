// Put categories, or the items of one category, in the order customers see (08 §6).
"use client";
import type { DraftOperation, MenuWire } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, SortableList, type SortableEntry } from "@maple/ui";
import { useState } from "react";

/** Entries in their current order: a category's items, or the categories themselves when none is picked. */
export function entriesToOrder(menu: MenuWire, category: string | null): SortableEntry[] {
  const bySort = (a: { sort: number }, b: { sort: number }) => a.sort - b.sort;
  return category === null
    ? [...menu.categories].sort(bySort).map((c) => ({ id: c.key, name: c.name }))
    : menu.items.filter((i) => i.category_key === category).sort(bySort).map((i) => ({ id: i.stable_key, name: i.name }));
}

export function OrderEditor({ menu, category, pending, onSave, onDone }: {
  readonly menu: MenuWire; readonly category: string | null; readonly pending: boolean;
  readonly onSave: (ops: DraftOperation[]) => Promise<boolean>; readonly onDone: () => void;
}) {
  const t = useT();
  const [entries, setEntries] = useState(() => entriesToOrder(menu, category));
  const save = async () => {
    const keys = entries.map((e) => e.id);
    if (await onSave([category === null ? { op: "reorder", target: "categories", keys } : { op: "reorder", target: "items", category_key: category, keys }])) onDone();
  };
  return (
    <div className="flex flex-col gap-5">
      <SortableList label={t(category === null ? "menu.order.categories" : "menu.order.items")} entries={entries}
        onOrder={(ids) => setEntries((list) => ids.flatMap((id) => list.filter((e) => e.id === id)))} />
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onDone}>{t("common.actions.cancel")}</Button>
        <Button variant="primary" busy={pending} onClick={() => void save()}>{t("menu.order.save")}</Button>
      </div>
    </div>
  );
}
