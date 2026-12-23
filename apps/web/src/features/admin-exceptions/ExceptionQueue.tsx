// Orders that need a person (specs/09 §4), most serious first as the API sorts them. Refreshes itself while open.
"use client";
import type { ExceptionList, ExceptionRow } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { CheckCircleIcon, EmptyState, PageBody, Panel, StatusChip, ViewPanel, ViewTabs, type Tone } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { ExceptionSheet } from "./ExceptionSheet.tsx";
import { EXCEPTION_TABS, type ExceptionTab } from "./tabs.ts";

const TONE: Record<ExceptionRow["severity"], Tone> = { P0: "danger", P1: "danger", P2: "warning", P3: "neutral" };
const REFRESH_MS = 30_000;

export function ExceptionQueue({ tab, list, theme }: { readonly tab: ExceptionTab; readonly list: ExceptionList; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);
  const open = list.exceptions.find((x) => x.id === openId) ?? null;
  const time = (iso: string) => formatScheduled(iso, locale, ADMIN_TIME_ZONE);
  return (
    <>
      <AdminHeader title={t("admin.exceptions.title")} theme={theme} />
      <PageBody>
        <ViewTabs label={t("admin.exceptions.title")} value={tab} onValueChange={(v) => router.push(`/admin/exceptions?status=${v}`)}
          tabs={EXCEPTION_TABS.map((v) => ({ value: v, label: t(`admin.exceptions.tabs.${v}`), ...(v === tab ? { count: list.exceptions.length } : {}) }))}>
          <ViewPanel value={tab} className="pt-6 outline-none">
            <Panel bodyClassName="p-0">
              {list.exceptions.length === 0 ? <EmptyState icon={CheckCircleIcon} title={t("admin.exceptions.empty")} body={t("admin.exceptions.emptyBody")} /> : (
                <ul className="divide-y divide-line">
                  {list.exceptions.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => setOpenId(x.id)} aria-label={t("admin.exceptions.open", { type: t(`admin.exceptions.type.${x.type}`), store: x.store_name })}
                        className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-sm py-4 text-left hover:bg-sunken sm:-mx-3 sm:w-[calc(100%+24px)] sm:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset">
                        <StatusChip tone={x.status === "RESOLVED" ? "success" : TONE[x.severity]}>{x.severity}</StatusChip>
                        <span className="min-w-0 flex-1 basis-52">
                          <span className="block text-[15px] font-medium text-ink">{t(`admin.exceptions.type.${x.type}`)}</span>
                          <span className="block truncate text-sm text-ink-subtle">{x.short_code ?? t("admin.exceptions.noOrder")} · {x.store_name}</span>
                        </span>
                        <span className={`m-tnum text-sm ${x.overdue ? "font-medium text-danger" : "text-ink-muted"}`}>
                          {x.status === "RESOLVED" ? t("admin.exceptions.raised", { time: time(x.created_at) }) : t(x.overdue ? "admin.exceptions.overdue" : "admin.exceptions.due", { time: time(x.sla_due_at) })}
                        </span>
                        <span className="w-24 text-sm text-ink-muted">{t(x.assigned_to_me ? "admin.exceptions.mine" : x.assigned ? "admin.exceptions.taken" : "admin.exceptions.free")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </ViewPanel>
        </ViewTabs>
      </PageBody>
      {open ? <ExceptionSheet key={open.id} x={open} onClose={() => setOpenId(null)} onChanged={() => router.refresh()} /> : null}
    </>
  );
}
