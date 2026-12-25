// Stores by status, oldest submission first (specs/09 §2). Each row says what stands between the store and going live.
"use client";
import type { AdminStoreList, AdminStoreRow } from "@maple/contracts";
import { formatCount, formatScheduled, useLocale, useT } from "@maple/i18n";
import { ChevronRightIcon, Icon, PageBody, Panel, StatusChip, ViewPanel, ViewTabs } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ListFoot, ListSearch, useListSearch } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, ConsoleEmpty, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { STORE_TABS, type StoreTab } from "./tabs.ts";

function Progress({ s }: { readonly s: AdminStoreRow }) {
  const t = useT();
  if (s.status !== "READY_FOR_REVIEW") return <StatusChip tone={s.status === "LIVE" ? "success" : "danger"}>{t(`admin.stores.tabs.${s.status as StoreTab}`)}</StatusChip>;
  if (s.awaiting_cosign) return <StatusChip tone="warning">{t("admin.stores.cosign")}</StatusChip>;
  if (s.blockers.length === 0) return <StatusChip tone="success">{t("admin.stores.ready")}</StatusChip>;
  return <StatusChip tone="neutral">{t("admin.stores.open", { count: s.blockers.length })}</StatusChip>;
}

/** Counted from the rows of this tab only; the other tabs are a click away. */
function useFigures(stores: readonly AdminStoreRow[], review: boolean): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const n = (count: number) => formatCount(count, locale);
  const blocked = stores.filter((s) => s.blockers.length > 0).length;
  if (!review) return [{ label: t("admin.stores.figures.tab"), value: n(stores.length) }, { label: t("admin.stores.figures.checks"), value: n(blocked) }];
  const cosign = stores.filter((s) => s.awaiting_cosign).length;
  return [
    { label: t("admin.stores.figures.tab"), value: n(stores.length) },
    { label: t("admin.stores.ready"), value: n(stores.filter((s) => !s.awaiting_cosign && s.blockers.length === 0).length) },
    { label: t("admin.stores.figures.cosign"), value: n(cosign) },
    { label: t("admin.stores.figures.checks"), value: n(blocked) },
  ];
}

function Row({ s }: { readonly s: AdminStoreRow }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="relative flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 hover:bg-sunken sm:-mx-3 sm:rounded-sm sm:px-3">
      <div className="min-w-0 flex-1 basis-56">
        <Link href={`/admin/stores/${s.id}`} className="text-[15px] font-medium text-ink outline-none after:absolute after:inset-0 focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-focus">{s.name}</Link>
        <p className="truncate text-sm text-ink-subtle">{s.merchant_name} · {s.city}, {s.province}</p>
      </div>
      {s.submitted_at ? <p className="m-tnum text-sm text-ink-subtle">{t("admin.stores.submitted", { time: formatScheduled(s.submitted_at, locale, ADMIN_TIME_ZONE) })}</p> : null}
      <Progress s={s} />
      <Icon icon={ChevronRightIcon} size={18} className="hidden text-ink-subtle sm:block" />
    </li>
  );
}

export function StoreQueue({ tab, list }: { readonly tab: StoreTab; readonly list: AdminStoreList }) {
  const t = useT();
  const router = useRouter();
  const review = tab === "READY_FOR_REVIEW";
  const figures = useFigures(list.stores, review);
  const search = useListSearch(list.stores, (s) => [s.name, s.merchant_name, s.city]);
  return (
    <>
      <AdminHeader title={t("admin.stores.title")} />
      <PageBody>
        <FigureStrip figures={figures} />
        <ViewTabs label={t("admin.stores.title")} value={tab} onValueChange={(v) => router.push(`/admin/stores?status=${v}`)}
          tabs={STORE_TABS.map((v) => ({ value: v, label: t(`admin.stores.tabs.${v}`), ...(v === tab ? { count: list.stores.length } : {}) }))}>
          <ViewPanel value={tab} className="pt-6 outline-none">
            <Panel title={t(`admin.stores.tabs.${tab}`)} {...(list.stores.length > 0 ? { actions: <ListSearch label={t("admin.stores.search")} value={search.query} onChange={search.setQuery} /> } : {})}>
              {list.stores.length === 0 ? (
                <ConsoleEmpty art="food" title={t(review ? "admin.stores.emptyReview" : "admin.stores.empty")} {...(review ? { body: t("admin.stores.emptyReviewBody") } : {})} />
              ) : (
                <ListFoot search={search}><ul className="-mt-2 divide-y divide-line">{search.shown.map((s) => <Row key={s.id} s={s} />)}</ul></ListFoot>
              )}
            </Panel>
          </ViewPanel>
        </ViewTabs>
      </PageBody>
    </>
  );
}
