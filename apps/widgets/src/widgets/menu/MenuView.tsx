// menu (06 §8) ← get_restaurant_menu. List ⇄ item sheet; "Add" goes through the host bridge (create_cart, then
// update_cart). The mini-cart bar shows count and subtotal from the latest cart result, and "Review" asks the agent.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useEffect, useMemo, useState } from "react";
import { Button, Notice } from "../../controls/index.ts";
import type { HostBridge } from "../../host/index.ts";
import type { CompactMenu, FullMenu } from "../../payloads/index.ts";
import { ItemSheet } from "./ItemSheet.tsx";
import { CategoryChips, MenuList } from "./MenuList.tsx";
import { buildMenuModel, filterMenu, type MenuItemModel } from "./menuModel.ts";
import { useMenuCart } from "./useMenuCart.ts";
import { errorText } from "../../host/index.ts";

function MiniCartBar({ count, subtotalCents, onReview }: { readonly count: number; readonly subtotalCents: number; readonly onReview: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="w-bar">
      <span className="w-stack">
        <span className="w-row__name">{t("agent.widget.items", { count })}</span>
        <span className="w-meta w-tnum">{t("agent.widget.subtotal")} {formatCents(subtotalCents, locale)}</span>
      </span>
      <Button variant="primary" onClick={onReview}>{t("agent.widget.review")}</Button>
    </div>
  );
}

export function MenuView({ menu, fullMenu, bridge }: { readonly menu: CompactMenu; readonly fullMenu: FullMenu | null; readonly bridge: HostBridge }) {
  const t = useT();
  const model = useMemo(() => buildMenuModel(menu, fullMenu), [menu, fullMenu]);
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<MenuItemModel | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const { state, add } = useMenuCart(bridge, model.storeSlug);
  const visible = useMemo(() => filterMenu(model, category, query), [model, category, query]);
  // Closing the sheet puts focus back on the row that opened it (keyboard and screen-reader users keep their place).
  useEffect(() => {
    if (open || !returnTo) return;
    Array.from(document.querySelectorAll<HTMLElement>("[data-item-key]")).find((el) => el.dataset.itemKey === returnTo)?.focus();
    setReturnTo(null);
  }, [open, returnTo]);

  const errorNote = state.error && <Notice tone="danger">{errorText(t, state.error)}</Notice>;
  if (open) {
    return (
      <>
        <ItemSheet
          item={open} groups={model.groups} busy={state.busy} onClose={() => setOpen(null)}
          onAdd={(req) => void add(req).then((ok) => { if (ok) { setAdded(open.name); setOpen(null); } })}
        />
        {errorNote && <div className="w-root">{errorNote}</div>}
      </>
    );
  }
  return (
    <section className="w-root" aria-labelledby="w-menu-title">
      <header className="w-head">
        <h2 id="w-menu-title" className="w-title">{model.storeName}</h2>
        <span className="w-status">
          <span className={`w-dot ${menu.store.open_now ? "w-dot--open" : "w-dot--closed"}`} aria-hidden="true" />
          {menu.store.open_now ? t("agent.widget.openNow") : t("agent.widget.closed")}
        </span>
      </header>
      <input
        className="w-input" type="search" value={query} onChange={(e) => setQuery(e.currentTarget.value)} maxLength={60}
        aria-label={t("agent.widget.search")} placeholder={t("agent.widget.search")}
      />
      <CategoryChips categories={model.categories} selected={category} onSelect={setCategory} />
      {added && <Notice tone="info">{t("agent.widget.added")} · {added}</Notice>}
      {errorNote}
      <MenuList categories={visible} onOpen={(item) => { setAdded(null); setReturnTo(item.key); setOpen(item); }} />
      <p className="w-meta">{t("agent.widget.allergenNote")}</p>
      {state.summary && state.summary.itemCount > 0 && (
        <MiniCartBar
          count={state.summary.itemCount} subtotalCents={state.summary.subtotalCents}
          onReview={() => void bridge.sendMessage(t("agent.widget.reviewMessage"))}
        />
      )}
    </section>
  );
}
