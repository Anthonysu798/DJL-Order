// "Page not found". Links a person may not open land here too, so it never says whether the thing exists (AGENTS §5:
// 404, not 403) and shows no reference: a 404 has none. Every area of the site shows it, so by itself it stays neutral;
// `orders` adds what only makes sense on the customer site.
"use client";
import { useT } from "@maple/i18n";
import { FileNotFoundIcon } from "@maple/ui";
import { beat, StateFrame, StateIcon, StateLink } from "./StateFrame.tsx";

export interface NotFoundViewProps {
  /** True outside the customer frame. */
  readonly standalone?: boolean;
  /** On the customer site: say that an order belongs to the account that placed it, and link to the orders. */
  readonly orders?: boolean;
}

export function NotFoundView({ standalone = false, orders = false }: NotFoundViewProps) {
  const t = useT();
  return (
    <StateFrame photo="dumplings" standalone={standalone}>
      <StateIcon icon={FileNotFoundIcon} />
      <h1 className="ss-h rise">{t("missing.title")}</h1>
      <p className="ss-lead rise" style={beat(1)}>{t(orders ? "missing.bodyCustomer" : "missing.body")}</p>
      <StateLink plain={standalone} href="/" className="btn k d lg press wb-wide ss-go rise" style={beat(2)}>{t("missing.home")}</StateLink>
      {orders ? <p className="ss-2 rise" style={beat(3)}><StateLink plain={standalone} href="/account/orders" className="wb-lk">{t("missing.orders")}</StateLink></p> : null}
    </StateFrame>
  );
}
