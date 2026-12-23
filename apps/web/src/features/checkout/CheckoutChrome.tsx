// Page chrome for the public checkout: a slim header, the persistent test-mode banner (CHK-009) and the store line.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Brand, ChatIcon, Icon, ShieldIcon } from "@maple/ui";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";

export function CheckoutHeader() {
  const t = useT();
  return (
    <header className="px-3 pt-3">
      <div className="m-glass mx-auto flex w-full max-w-[512px] items-center justify-between gap-3 rounded-full border border-line py-1.5 pr-2 pl-5 shadow-card sm:pl-6">
        <Brand />
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-sm text-ink-muted min-[420px]:inline-flex"><Icon icon={ShieldIcon} size={16} />{t("checkout.secure")}</span>
          <LanguagePicker />
        </div>
      </div>
      <MachineDraftedNotice className="mx-auto w-full max-w-[560px] px-4 pt-2 sm:px-6" />
    </header>
  );
}

/** Stays on screen for the whole visit whenever the checkout is not live (CHK-009). */
export function TestModeBanner() {
  const t = useT();
  return (
    <div className="sticky top-0 z-10 bg-warning-wash">
      <div className="mx-auto w-full max-w-[560px] px-4 py-2.5 text-sm text-ink sm:px-6" role="note">
        <strong className="font-medium">{t("checkout.testBanner")}</strong> <span className="text-ink-muted">{t("checkout.testBannerBody")}</span>
      </div>
    </div>
  );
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
    <section aria-labelledby="checkout-store" className="flex flex-col gap-2 pt-8">
      {ASSISTANTS.has(review.channel) ? (
        <p className="inline-flex items-center gap-1.5 text-sm text-ink-subtle"><Icon icon={ChatIcon} size={16} />{t(`checkout.fromChannel.${channel}`)}</p>
      ) : null}
      <h1 id="checkout-store" className="font-display text-[40px] leading-[1.03] font-medium tracking-[-0.025em] text-balance break-words text-ink sm:text-[56px]">{review.store.name}</h1>
      <p className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[15px] text-ink-muted">
        <span className="font-medium text-ink">{pickup ? t("checkout.store.pickup") : t("checkout.store.delivery")}</span>
        {readyAt ? <span className="m-tnum">· {t("checkout.store.readyAround", { time: formatClock(readyAt, locale, zone) })}</span> : null}
      </p>
      {pickup && review.store.pickup_instructions ? (
        <p className="text-sm text-ink-muted"><span className="font-medium text-ink">{t("checkout.store.instructions")}:</span> {review.store.pickup_instructions}</p>
      ) : null}
    </section>
  );
}
