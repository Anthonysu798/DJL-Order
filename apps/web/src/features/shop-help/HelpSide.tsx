// Beside the answers on a wide screen: the customer's orders (a shortcut to an order's own help page) and three notes.
// The notes are also drawn at the end of the column, where narrower screens have no side panel (help.css shows one).
"use client";
import { useT } from "@maple/i18n";
import { Alert02Icon, Icon, ImageAdd02Icon, SquareLock02Icon } from "@maple/ui";
import { HelpSideOrders } from "./HelpOrders.tsx";
import type { HelpOrdersState } from "./helpOrders.ts";

export function HelpTips({ inColumn = false }: { readonly inColumn?: boolean }) {
  const t = useT();
  return (
    <section className={inColumn ? "hp-tips-in" : undefined}>
      <h2>{t("help.side.tips")}</h2>
      <p className="hp-tip"><Icon icon={SquareLock02Icon} className="i s" /><span>{t("help.tips.secrets")}</span></p>
      <p className="hp-tip"><Icon icon={ImageAdd02Icon} className="i s" /><span>{t("help.tips.photos")}</span></p>
      <p className="hp-tip"><Icon icon={Alert02Icon} className="i s" /><span>{t("help.tips.emergency")}</span></p>
    </section>
  );
}

export function HelpSide({ orders }: { readonly orders: HelpOrdersState }) {
  const t = useT();
  return (
    <aside className="hp-side" aria-label={t("help.side.label")}>
      <HelpSideOrders state={orders} />
      <HelpTips />
    </aside>
  );
}
