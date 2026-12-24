// Page chrome for the public checkout: a plain header bar, the persistent test-mode line (CHK-009) and the store.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Icon, LockIcon } from "@maple/ui";
import { PAGE_TITLE, PlainHeader, TestLine } from "../plain-page/index.ts";

export function CheckoutHeader() {
  const t = useT();
  return <PlainHeader aside={<span className="hidden items-center gap-1.5 text-sm text-ink-muted min-[420px]:inline-flex"><Icon icon={LockIcon} size={16} />{t("checkout.secure")}</span>} />;
}

export function TestModeBanner() {
  const t = useT();
  return <TestLine more={t("checkout.testBannerBody")}>{t("checkout.testBanner")}</TestLine>;
}

const ASSISTANTS = new Set(["CHATGPT", "CLAUDE", "OTHER_MCP"]);

export function StoreHeader({ review }: { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  const pickup = review.quote.fulfillment === "PICKUP";
  const readyAt = review.quote.estimated_ready_at;
  const zone = review.store.timezone; // the restaurant's clock, wherever the customer is (M8 A10)
  const channel = review.channel === "CHATGPT" || review.channel === "CLAUDE" ? review.channel : "other";
  return (
    <section aria-labelledby="checkout-store">
      <h1 id="checkout-store" className={PAGE_TITLE}>{review.store.name}</h1>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[15px] text-ink-muted">
        <span className="font-medium text-ink">{pickup ? t("checkout.store.pickup") : t("checkout.store.delivery")}</span>
        {readyAt ? <span className="m-tnum">{t("checkout.store.readyAround", { time: formatClock(readyAt, locale, zone) })}</span> : null}
      </p>
      {ASSISTANTS.has(review.channel) ? <p className="mt-1 text-sm text-ink-subtle">{t(`checkout.fromChannel.${channel}`)}</p> : null}
      {pickup && review.store.pickup_instructions ? (
        <p className="mt-4 max-w-[60ch] text-sm break-words text-ink-muted">
          <span className="block font-medium text-ink">{t("checkout.store.instructions")}</span> {review.store.pickup_instructions}
        </p>
      ) : null}
    </section>
  );
}
