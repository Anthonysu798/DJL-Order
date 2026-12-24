// Placeholder for merchant pages built in later milestones; keeps navigation honest.
"use client";
import { useT, type MessageKey } from "@maple/i18n";
import { EmptyState, PackageIcon, PageBody } from "@maple/ui";
import { MerchantHeader } from "../merchant-shell/index.ts";

export function ComingSoon({ titleKey, milestone }: { readonly titleKey: MessageKey; readonly milestone: string }) {
  const t = useT();
  return (
    <>
      <MerchantHeader title={t(titleKey)} />
      <PageBody>
        <div className="rounded-md bg-sunken px-5">
          <EmptyState icon={PackageIcon} title={t("common.states.emptyTitle")} body={t("common.states.comingIn", { milestone })} />
        </div>
      </PageBody>
    </>
  );
}
