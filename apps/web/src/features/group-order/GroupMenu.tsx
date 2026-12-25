// The restaurant's menu inside a group order. A chosen dish goes to this friend's part of the cart, not to a cart of their own.
"use client";
import type { GroupLineOperation, JoinedGroup, PublicItem, PublicMenuResponse } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { Alert02Icon, Icon } from "@maple/ui";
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

  /** Answers whether the dish went in, as the menu's cards and the dish sheet expect. */
  const add = async (line: Extract<GroupLineOperation, { op: "add" }>): Promise<boolean> => {
    const went = await onChange([line]);
    if (went) { setAdded(t("group.friend.added", { name: item?.name ?? "" })); setItem(null); } else void load(); // perhaps it just sold out
    return went;
  };
  return (
    <section aria-label={t("group.friend.menu")} className="go-menu">
      <div className="sec-h"><h2>{t("group.friend.menu")}</h2></div>
      <p role="status" className="cx-sr">{added}</p>
      {menu === null ? <div aria-busy="true" className="go-sk-items"><span className="sk" /><span className="sk" /><span className="sk" /><span className="sk" /></div>
        : menu === "failed" ? (
          <div className="go-note warn" role="alert">
            <span className="st" aria-hidden="true"><Icon icon={Alert02Icon} className="i" /></span>
            <p>{t("group.friend.menuFailed")}</p>
            <button type="button" className="btn w press wb-sm" onClick={() => void load()}>{t("common.actions.retry")}</button>
          </div>
        ) : <MenuBrowser menu={menu} orderable={canOrder(menu) || menu.store.ordering === "CLOSED"} busy={busy} problem={problem ? t(problem) : null} item={item} onItem={(next) => { onClear(); setItem(next); }} onAdd={add} />}
    </section>
  );
}
