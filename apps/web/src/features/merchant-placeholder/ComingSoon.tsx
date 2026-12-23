// Placeholder for merchant pages built in later milestones; keeps navigation honest.
"use client";
import { useT, type MessageKey } from "@maple/i18n";
import { EmptyState, PackageIcon, PageBody } from "@maple/ui";
import { MerchantHeader } from "../merchant-shell/index.ts";

export function ComingSoon({ titleKey, milestone, theme }: { readonly titleKey: MessageKey; readonly milestone: string; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  return (
    <>
      <MerchantHeader title={t(titleKey)} theme={theme} />
      <PageBody>
        <div className="rounded-md bg-sunken px-5">
          <EmptyState icon={PackageIcon} title={t("common.states.emptyTitle")} body={t("common.states.comingIn", { milestone })} />
        </div>
      </PageBody>
    </>
  );
}
