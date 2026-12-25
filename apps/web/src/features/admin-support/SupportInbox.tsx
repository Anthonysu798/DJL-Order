// The support inbox (specs/09 §5): most urgent first as the API sorts it. No customer words or details in the list.
"use client";
import type { SupportCaseList, SupportCaseRow, SupportCategory } from "@maple/contracts";
import { formatCount, formatScheduled, useLocale, useT } from "@maple/i18n";
import { ChevronRightIcon, Icon, PageBody, Panel, ViewPanel, ViewTabs } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ListFoot, ListSearch, useListSearch } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, ConsoleEmpty, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { CaseState } from "./CaseState.tsx";
import { SUPPORT_CATEGORIES, SUPPORT_VIEWS, type SupportView } from "./views.ts";

const REFRESH_MS = 30_000;
interface Props { readonly view: SupportView; readonly category: SupportCategory | null; readonly list: SupportCaseList }
const isDone = (c: SupportCaseRow) => c.status === "RESOLVED" || c.status === "CLOSED";

/** Counted from the cases of this view and kind only. */
function useFigures(cases: readonly SupportCaseRow[], view: SupportView): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const n = (count: number) => formatCount(count, locale);
  if (view === "DONE") return [{ label: t("tools.support.figures.closed"), value: n(cases.length) }, { label: t("tools.support.figures.withOrder"), value: n(cases.filter((c) => c.order_id !== null).length) }];
  const open = cases.filter((c) => !isDone(c));
  const urgent = open.filter((c) => c.priority === "URGENT").length;
  return [
    { label: t("tools.support.figures.open"), value: n(open.length) },
    { label: t("tools.support.figures.reply"), value: n(open.filter((c) => c.needs_reply).length) },
    { label: t("tools.support.figures.urgent"), value: n(urgent), note: t(urgent ? "tools.support.figures.urgentNote" : "tools.support.figures.noUrgent"), bad: urgent > 0 },
    { label: t("tools.support.figures.running"), value: n(open.filter((c) => c.order_running).length) },
  ];
}

function Row({ c }: { readonly c: SupportCaseRow }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="relative flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 hover:bg-sunken sm:-mx-3 sm:rounded-sm sm:px-3">
      <div className="min-w-0 flex-1 basis-56">
        <Link href={`/admin/support/${c.id}`} className="text-[15px] font-medium text-ink outline-none after:absolute after:inset-0 focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-focus">{t(`tools.support.category.${c.category}`)}</Link>
        <p className="truncate text-sm text-ink-subtle">{c.short_code ? <span className="m-code">{c.short_code}</span> : t("admin.exceptions.noOrder")} · {c.store_name ?? t("tools.support.noStore")}</p>
      </div>
      <p className="m-tnum text-sm text-ink-subtle">{t("tools.support.opened", { time: formatScheduled(c.created_at, locale, ADMIN_TIME_ZONE) })}</p>
      <CaseState c={c} />
      <span className="w-20 text-sm text-ink-subtle">{t(c.assigned_to_me ? "admin.exceptions.mine" : c.assigned ? "admin.exceptions.taken" : "admin.exceptions.free")}</span>
      <Icon icon={ChevronRightIcon} size={18} className="hidden text-ink-subtle sm:block" />
    </li>
  );
}

export function SupportInbox({ view, category, list }: Props) {
  const t = useT();
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);
  const go = (v: string, c: string | null) => router.push(`/admin/support?${new URLSearchParams({ view: v, ...(c ? { category: c } : {}) }).toString()}`);
  const figures = useFigures(list.cases, view);
  const search = useListSearch(list.cases, (c) => [c.short_code, c.store_name, t(`tools.support.category.${c.category}`)]);
  return (
    <>
      <AdminHeader title={t("tools.support.title")} />
      <PageBody>
        <FigureStrip figures={figures} />
        <div className="flex flex-col gap-1.5 sm:max-w-64">
          <label htmlFor="support-kind" className="text-sm font-medium text-ink">{t("tools.support.kind")}</label>
          <select id="support-kind" value={category ?? ""} onChange={(e) => go(view, e.target.value || null)} className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong">
            <option value="">{t("tools.support.allKinds")}</option>
            {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{t(`tools.support.category.${c}`)}</option>)}
          </select>
        </div>
        <ViewTabs label={t("tools.support.title")} value={view} onValueChange={(v) => go(v, category)}
          tabs={SUPPORT_VIEWS.map((v) => ({ value: v, label: t(`tools.support.views.${v}`), ...(v === view ? { count: list.cases.length } : {}) }))}>
          <ViewPanel value={view} className="pt-6 outline-none">
            <Panel title={t(`tools.support.views.${view}`)} {...(list.cases.length > 0 ? { actions: <ListSearch label={t("tools.support.search")} value={search.query} onChange={search.setQuery} /> } : {})}>
              {list.cases.length === 0 ? <ConsoleEmpty art="ticket" title={t("tools.support.empty")} body={t("tools.support.emptyBody")} /> : (
                <ListFoot search={search}><ul className="-mt-2 divide-y divide-line">{search.shown.map((c) => <Row key={c.id} c={c} />)}</ul></ListFoot>
              )}
            </Panel>
          </ViewPanel>
        </ViewTabs>
      </PageBody>
    </>
  );
}
