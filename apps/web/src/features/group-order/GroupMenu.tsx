// The restaurant's menu inside a group order. A chosen dish goes to this friend's part of the cart, not to a cart of their own.
"use client";
import type { GroupLineOperation, JoinedGroup, PublicItem, PublicMenuResponse } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { Button, Notice, Skeleton } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { canOrder, MenuBrowser } from "../shop-store/index.ts";
import { groupApi } from "./groupApi.ts";

interface Props {
  readonly store: JoinedGroup["store"]; readonly busy: boolean; readonly problem: MessageKey | null;
  readonly onChange: (operations: readonly GroupLineOperation[]) => Promise<boolean>; readonly onClear: () => void;
}

export function GroupMenu({ store, busy, problem, onChange, onClear }: Props) {
  const t = useT();
  const [menu, setMenu] = useState<PublicMenuResponse | "failed" | null>(null);
  const [item, setItem] = useState<PublicItem | null>(null);
  const [added, setAdded] = useState("");
  const load = useCallback(async () => {
    setMenu((held) => (held === "failed" ? null : held));
    await groupApi.menu(store.slug).then(setMenu, () => setMenu((held) => held ?? "failed"));
  }, [store.slug]);
  useEffect(() => { void load(); }, [load]);

  const add = async (line: Extract<GroupLineOperation, { op: "add" }>) => {
    if (await onChange([line])) { setAdded(t("group.friend.added", { name: item?.name ?? "" })); setItem(null); } else void load(); // perhaps it just sold out
  };
  return (
    <section aria-label={t("group.friend.menu")} className="mt-10">
      <h2 className="mb-6 text-2xl leading-8 font-bold tracking-[-0.01em] text-ink">{t("group.friend.menu")}</h2>
      <p role="status" className="sr-only">{added}</p>
      {menu === null ? <div aria-busy className="flex flex-col gap-4"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
        : menu === "failed" ? <Notice tone="danger" role="alert" action={<Button size="sm" shape="key" className="min-h-11" onClick={() => void load()}>{t("common.actions.retry")}</Button>}>{t("group.friend.menuFailed")}</Notice>
          : <MenuBrowser menu={menu} orderable={canOrder(menu) || menu.store.ordering === "CLOSED"} busy={busy} problem={problem ? t(problem) : null} item={item} onItem={(next) => { onClear(); setItem(next); }} onAdd={(line) => void add(line)} />}
    </section>
  );
}
