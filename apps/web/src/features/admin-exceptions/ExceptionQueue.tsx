// Orders that need a person (specs/09 §4), most serious first as the API sorts them. Refreshes itself while open.
"use client";
import type { ExceptionList, ExceptionRow } from "@maple/contracts";
import { formatCount, formatScheduled, useLocale, useT } from "@maple/i18n";
import { PageBody, Panel, StatusChip, ViewPanel, ViewTabs, type Tone } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ListFoot, ListSearch, useListSearch } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, ConsoleEmpty, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { ExceptionSheet } from "./ExceptionSheet.tsx";
import { EXCEPTION_TABS, type ExceptionTab } from "./tabs.ts";

const TONE: Record<ExceptionRow["severity"], Tone> = { P0: "danger", P1: "danger", P2: "warning", P3: "neutral" };
const REFRESH_MS = 30_000;

/** Counted from the rows on the page. The resolved tab has nothing left to do, so it says how they were closed. */
function useFigures(rows: readonly ExceptionRow[], tab: ExceptionTab): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const n = (count: number) => formatCount(count, locale);
  if (tab === "RESOLVED") {
    return [{ label: t("admin.exceptions.figures.resolved"), value: n(rows.length) }, { label: t("admin.exceptions.figures.auto"), value: n(rows.filter((x) => x.resolution_code === "AUTO_CLEARED").length) }];
  }
  const open = rows.filter((x) => x.status !== "RESOLVED");
  const overdue = open.filter((x) => x.overdue).length;
  return [
    { label: t("admin.exceptions.figures.open"), value: n(open.length) },
    { label: t("admin.exceptions.figures.overdue"), value: n(overdue), note: t(overdue ? "admin.exceptions.figures.overdueNote" : "admin.exceptions.figures.inTime"), bad: overdue > 0 },
    { label: t("admin.exceptions.figures.mine"), value: n(open.filter((x) => x.assigned_to_me).length) },
    { label: t("admin.exceptions.figures.free"), value: n(open.filter((x) => !x.assigned).length) },
  ];
}

function Row({ x, onOpen }: { readonly x: ExceptionRow; readonly onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const time = (iso: string) => formatScheduled(iso, locale, ADMIN_TIME_ZONE);
  return (
    <li>
      <button type="button" onClick={onOpen} aria-label={t("admin.exceptions.open", { type: t(`admin.exceptions.type.${x.type}`), store: x.store_name })}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-sm py-3.5 text-left hover:bg-sunken focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none focus-visible:ring-inset sm:-mx-3 sm:w-[calc(100%+24px)] sm:px-3">
        <StatusChip tone={x.status === "RESOLVED" ? "success" : TONE[x.severity]}>{x.severity}</StatusChip>
        <span className="min-w-0 flex-1 basis-52">
          <span className="block text-[15px] font-medium text-ink">{t(`admin.exceptions.type.${x.type}`)}</span>
          <span className="block truncate text-sm text-ink-subtle">{x.short_code ? <span className="m-code">{x.short_code}</span> : t("admin.exceptions.noOrder")} · {x.store_name}</span>
        </span>
        <span className={`m-tnum text-sm ${x.overdue && x.status !== "RESOLVED" ? "font-medium text-danger" : "text-ink-subtle"}`}>
          {x.status === "RESOLVED" ? t("admin.exceptions.raised", { time: time(x.created_at) }) : t(x.overdue ? "admin.exceptions.overdue" : "admin.exceptions.due", { time: time(x.sla_due_at) })}
        </span>
        <span className="w-24 text-sm text-ink-subtle">{t(x.assigned_to_me ? "admin.exceptions.mine" : x.assigned ? "admin.exceptions.taken" : "admin.exceptions.free")}</span>
      </button>
    </li>
  );
}

export function ExceptionQueue({ tab, list }: { readonly tab: ExceptionTab; readonly list: ExceptionList }) {
  const t = useT();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);
  const figures = useFigures(list.exceptions, tab);
  const search = useListSearch(list.exceptions, (x) => [x.short_code, x.store_name, t(`admin.exceptions.type.${x.type}`)]);
  const open = list.exceptions.find((x) => x.id === openId) ?? null;
  return (
    <>
      <AdminHeader title={t("admin.exceptions.title")} />
      <PageBody>
        <FigureStrip figures={figures} />
        <ViewTabs label={t("admin.exceptions.title")} value={tab} onValueChange={(v) => router.push(`/admin/exceptions?status=${v}`)}
          tabs={EXCEPTION_TABS.map((v) => ({ value: v, label: t(`admin.exceptions.tabs.${v}`), ...(v === tab ? { count: list.exceptions.length } : {}) }))}>
          <ViewPanel value={tab} className="pt-6 outline-none">
            <Panel title={t(`admin.exceptions.tabs.${tab}`)} {...(list.exceptions.length > 0 ? { actions: <ListSearch label={t("admin.exceptions.search")} value={search.query} onChange={search.setQuery} /> } : {})}>
              {list.exceptions.length === 0 ? <ConsoleEmpty art="ticket" title={t("admin.exceptions.empty")} body={t("admin.exceptions.emptyBody")} /> : (
                <ListFoot search={search}><ul className="-mt-2 divide-y divide-line">{search.shown.map((x) => <Row key={x.id} x={x} onOpen={() => setOpenId(x.id)} />)}</ul></ListFoot>
              )}
            </Panel>
          </ViewPanel>
        </ViewTabs>
      </PageBody>
      {open ? <ExceptionSheet key={open.id} x={open} onClose={() => setOpenId(null)} onChanged={() => router.refresh()} /> : null}
    </>
  );
}
