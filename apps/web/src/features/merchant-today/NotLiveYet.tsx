// Today for a store that isn't live (DRAFT or READY_FOR_REVIEW): no sample orders, just the way back to setup.
"use client";
import { useT } from "@maple/i18n";
import { buttonVariants, ClockIcon, EmptyState, PageBody, Panel } from "@maple/ui";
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
              <Link href="/onboarding" className={buttonVariants({ variant: "primary" })}>
                {t("today.notLive.continue")}
              </Link>
            )} />
        </Panel>
      </PageBody>
    </>
  );
}
