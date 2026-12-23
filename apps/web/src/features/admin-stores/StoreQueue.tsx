// Stores by status, oldest submission first (specs/09 §2). Each row says what stands between the store and going live.
"use client";
import type { AdminStoreList, AdminStoreRow } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { ChevronRightIcon, EmptyState, Icon, PageBody, Panel, StatusChip, StoreIcon, ViewPanel, ViewTabs } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { STORE_TABS, type StoreTab } from "./tabs.ts";


function Progress({ s }: { readonly s: AdminStoreRow }) {
  const t = useT();
  if (s.status !== "READY_FOR_REVIEW") return <StatusChip tone={s.status === "LIVE" ? "success" : "danger"}>{t(`admin.stores.tabs.${s.status as StoreTab}`)}</StatusChip>;
  if (s.awaiting_cosign) return <StatusChip tone="warning">{t("admin.stores.cosign")}</StatusChip>;
  if (s.blockers.length === 0) return <StatusChip tone="success">{t("admin.stores.ready")}</StatusChip>;
  return <StatusChip tone="neutral">{t("admin.stores.open", { count: s.blockers.length })}</StatusChip>;
}

export function StoreQueue({ tab, list, theme }: { readonly tab: StoreTab; readonly list: AdminStoreList; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const review = tab === "READY_FOR_REVIEW";
  return (
    <>
      <AdminHeader title={t("admin.stores.title")} theme={theme} />
      <PageBody>
        <ViewTabs label={t("admin.stores.title")} value={tab} onValueChange={(v) => router.push(`/admin/stores?status=${v}`)}
          tabs={STORE_TABS.map((v) => ({ value: v, label: t(`admin.stores.tabs.${v}`), ...(v === tab ? { count: list.stores.length } : {}) }))}>
          <ViewPanel value={tab} className="pt-6 outline-none">
            <Panel bodyClassName="p-0">
              {list.stores.length === 0 ? (
                <EmptyState icon={StoreIcon} title={t(review ? "admin.stores.emptyReview" : "admin.stores.empty")} {...(review ? { body: t("admin.stores.emptyReviewBody") } : {})} />
              ) : (
                <ul className="divide-y divide-line">
                  {list.stores.map((s) => (
                    <li key={s.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 py-4 sm:-mx-3 sm:rounded-sm sm:px-3 hover:bg-sunken">
                      <div className="min-w-0 flex-1 basis-56">
                        <Link href={`/admin/stores/${s.id}`} className="font-display text-[17px] font-medium text-ink outline-none after:absolute after:inset-0 focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-focus">{s.name}</Link>
                        <p className="truncate text-sm text-ink-subtle">{s.merchant_name} · {s.city}, {s.province}</p>
                      </div>
                      {s.submitted_at ? <p className="m-tnum text-sm text-ink-muted">{t("admin.stores.submitted", { time: formatScheduled(s.submitted_at, locale, ADMIN_TIME_ZONE) })}</p> : null}
                      <Progress s={s} />
                      <Icon icon={ChevronRightIcon} size={18} className="hidden text-ink-subtle sm:block" />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </ViewPanel>
        </ViewTabs>
      </PageBody>
    </>
  );
}
