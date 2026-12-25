// "How you want it": the first step on the approved board. A checkout is made for pickup or for delivery before it gets
// here, so this step says which (it cannot switch), when the food is ready, and where: the pickup instructions, or the
// delivery address (AddressSection).
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Icon, InformationCircleIcon, Scooter01Icon, ShoppingBag01Icon } from "@maple/ui";
import type { ReactNode } from "react";
import { Block } from "./CheckoutControls.tsx";

export function HowBlock({ review, children }: { readonly review: CheckoutReview; readonly children?: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  const pickup = review.quote.fulfillment === "PICKUP";
  const readyAt = review.quote.estimated_ready_at;
  const zone = review.store.timezone; // the restaurant's clock, wherever the customer is (M8 A10)
  return (
    <Block first title={t("pay.how.title")}>
      <div className="tile co-mode">
        <span className="co-ic"><Icon icon={pickup ? ShoppingBag01Icon : Scooter01Icon} className="i" /></span>
        <div>
          <b>{pickup ? t("pay.how.pickupAt", { store: review.store.name }) : t("pay.how.delivery")}</b>
          {readyAt ? <span className="m">{t("checkout.store.readyAround", { time: formatClock(readyAt, locale, zone) })}</span> : null}
        </div>
      </div>
      {pickup && review.store.pickup_instructions ? (
        <div className="tile">
          <Icon icon={InformationCircleIcon} className="i" />
          <div><b>{t("checkout.store.instructions")}</b><span className="m">{review.store.pickup_instructions}</span></div>
        </div>
      ) : null}
      {children}
    </Block>
  );
}
