// Who sells the food and what happens when plans change, before Pay (S6, 04 §3.1): the restaurant's legal name, address and
// phone, and the cancel and refund rules in short. The full texts open beside the page, so nothing typed here is lost.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Section } from "@maple/ui";
import type { ReactNode } from "react";
import { PART } from "../plain-page/index.ts";
import { displayPhone } from "../phone-number/index.ts";

export function SellerSection({ seller }: { readonly seller: CheckoutReview["seller"] }) {
  const t = useT();
  return (
    <Section className={PART} title={t("checkout.seller.title")}>
      <p className="text-[15px] break-words text-ink">{t("checkout.seller.soldBy", { name: seller.legal_name })}</p>
      <p className="mt-0.5 text-[15px] break-words text-ink-muted">{seller.address}</p>
      <a href={`tel:${seller.phone}`} className="m-tnum inline-flex min-h-11 items-center text-[15px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
        {t("checkout.seller.phone", { number: displayPhone(seller.phone) })}
      </a>
      <p className="mt-1 max-w-[60ch] text-sm text-ink-muted">{t("checkout.seller.cancel")}</p>
      <p className="mt-2 max-w-[60ch] text-sm text-ink-muted">{t("checkout.seller.wrong")}</p>
    </Section>
  );
}

function LegalLink({ page, children }: { readonly page: "terms" | "refunds"; readonly children: ReactNode }) {
  const t = useT();
  return (
    <a href={`/legal/${page}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
      {children}<span className="sr-only"> ({t("checkout.pay.newTab")})</span>
    </a>
  );
}

/** Stands with every Pay button: ours, the test card's and Stripe's. The tap stores the version of these texts. */
export function TermsNote() {
  const t = useT();
  return (
    <div className="text-sm text-ink-subtle">
      <p>{t("checkout.pay.agree")}</p>
      <p className="flex flex-wrap gap-x-5"><LegalLink page="terms">{t("checkout.pay.terms")}</LegalLink><LegalLink page="refunds">{t("checkout.pay.refunds")}</LegalLink></p>
    </div>
  );
}
