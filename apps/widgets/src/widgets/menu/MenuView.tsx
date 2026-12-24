// menu (06 §8) ← get_restaurant_menu. List ⇄ dish; "Add" goes through the host bridge (create_cart, then update_cart).
// The foot shows count and subtotal from the latest cart result, and "Review cart" asks the assistant for the cart.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useEffect, useMemo, useState } from "react";
import { Button, Notice } from "../../controls/index.ts";
import { errorText, type HostBridge } from "../../host/index.ts";
import type { CompactMenu, FullMenu } from "../../payloads/index.ts";
import { ItemSheet } from "./ItemSheet.tsx";
import { MenuBrowser } from "./MenuBrowser.tsx";
import { buildMenuModel, type MenuItemModel } from "./menuModel.ts";
import { useMenuCart } from "./useMenuCart.ts";

function MiniCartBar({ count, subtotalCents, onReview }: { readonly count: number; readonly subtotalCents: number; readonly onReview: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="w-foot">
      <span className="w-stack">
        <span className="w-name">{t("agent.widget.items", { count })}</span>
        <span className="w-small w-num">{t("agent.widget.subtotal")} {formatCents(subtotalCents, locale)}</span>
      </span>
      <Button variant="primary" onClick={onReview}>{t("agent.widget.review")}</Button>
    </div>
  );
}

export function MenuView({ menu, fullMenu, bridge }: { readonly menu: CompactMenu; readonly fullMenu: FullMenu | null; readonly bridge: HostBridge }) {
  const t = useT();
  const locale = useLocale();
  const model = useMemo(() => buildMenuModel(menu, fullMenu), [menu, fullMenu]);
  const [open, setOpen] = useState<MenuItemModel | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const { state, add } = useMenuCart(bridge, model.storeSlug);
  // Closing the sheet puts focus back on the row that opened it (keyboard and screen-reader users keep their place).
  useEffect(() => {
    if (open || !returnTo) return;
    Array.from(document.querySelectorAll<HTMLElement>("[data-item-key]")).find((el) => el.dataset.itemKey === returnTo)?.focus();
    setReturnTo(null);
  }, [open, returnTo]);

  const errorNote = state.error && <Notice tone="danger">{errorText(t, state.error)}</Notice>;
  // The browser stays mounted behind an open dish, so its section, search and place in the list are kept.
  return (
    <>
      {open && (
        <ItemSheet
          item={open} groups={model.groups} busy={state.busy} error={errorNote} onClose={() => setOpen(null)}
          onAdd={(req) => void add(req).then((ok) => { if (ok) { setAdded(open.name); setOpen(null); } })}
        />
      )}
      <section className="w-root" aria-labelledby="w-menu-title" hidden={open !== null}>
        <header className="w-head">
          <h2 id="w-menu-title" className="w-title">{model.storeName}</h2>
          <span className="w-small">{menu.store.open_now ? t("agent.widget.openNow") : t("agent.widget.closed")}</span>
        </header>
        {model.serviceFeeCents > 0 && <p className="w-small w-num">{t("agent.widget.serviceFee", { fee: formatCents(model.serviceFeeCents, locale) })}</p>}
        {added && <Notice tone="done">{t("agent.widget.added")}: {added}</Notice>}
        {!open && errorNote}
        <MenuBrowser menu={menu} model={model} onOpen={(item) => { setAdded(null); setReturnTo(item.key); setOpen(item); }} />
        <p className="w-small">{t("agent.widget.allergenNote")}</p>
        {state.summary && state.summary.itemCount > 0 && (
          <MiniCartBar
            count={state.summary.itemCount} subtotalCents={state.summary.subtotalCents}
            onReview={() => void bridge.sendMessage(t("agent.widget.reviewMessage"))}
          />
        )}
      </section>
    </>
  );
}
