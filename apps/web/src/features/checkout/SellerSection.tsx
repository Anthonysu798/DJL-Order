// Who sells the food and what happens when plans change, before Pay (S6, 04 §3.1): the restaurant's legal name, address and
// phone, and the cancel and refund rules in short. The full texts open beside the page, so nothing typed here is lost.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import type { ReactNode } from "react";
import { displayPhone } from "../phone-number/index.ts";
import { Block } from "./CheckoutControls.tsx";

export function SellerSection({ seller }: { readonly seller: CheckoutReview["seller"] }) {
  const t = useT();
  return (
    <Block className="co-seller" title={t("checkout.seller.title")}>
      <p>{t("checkout.seller.soldBy", { name: seller.legal_name })}</p>
      <p className="m">{seller.address}</p>
      <a href={`tel:${seller.phone}`} className="tel">{t("checkout.seller.phone", { number: displayPhone(seller.phone) })}</a>
      <p className="m">{t("checkout.seller.cancel")}</p>
      <p className="m">{t("checkout.seller.wrong")}</p>
    </Block>
  );
}

function LegalLink({ page, children }: { readonly page: "terms" | "refunds"; readonly children: ReactNode }) {
  const t = useT();
  return (
    <a href={`/legal/${page}`} target="_blank" rel="noopener noreferrer">
      {children}<span className="cx-sr"> ({t("checkout.pay.newTab")})</span>
    </a>
  );
}

/** Stands under the Pay button, whichever one it is: ours, the test card's or Stripe's. The tap stores the version of
 *  these texts. */
export function TermsNote() {
  const t = useT();
  return (
    <>
      <p>{t("checkout.pay.agree")}</p>
      <p className="co-legal"><LegalLink page="terms">{t("checkout.pay.terms")}</LegalLink><LegalLink page="refunds">{t("checkout.pay.refunds")}</LegalLink></p>
    </>
  );
}
