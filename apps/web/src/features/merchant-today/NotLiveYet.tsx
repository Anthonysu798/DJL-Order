// Today for a store that isn't live (DRAFT or READY_FOR_REVIEW): no sample orders, just the way back to setup.
"use client";
import { useT } from "@maple/i18n";
import { ClockIcon, EmptyState, PageBody, Panel } from "@maple/ui";
import Link from "next/link";
import { MerchantHeader } from "../merchant-shell/index.ts";

export function NotLiveYet({ inReview, theme }: { readonly inReview: boolean; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  return (
    <>
      <MerchantHeader title={t("today.title")} theme={theme} />
      <PageBody>
        <Panel>
          <EmptyState icon={ClockIcon} title={inReview ? t("today.notLive.reviewTitle") : t("today.notLive.setupTitle")}
            body={inReview ? t("today.notLive.reviewBody") : t("today.notLive.setupBody")}
            action={inReview ? undefined : (
              <Link href="/onboarding" className="inline-flex min-h-11 items-center rounded-sm bg-accent px-5 text-[15px] font-medium text-on-accent hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                {t("today.notLive.continue")}
              </Link>
            )} />
        </Panel>
      </PageBody>
    </>
  );
}
