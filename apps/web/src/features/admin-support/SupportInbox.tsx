// The support inbox (specs/09 §5): most urgent first as the API sorts it. No customer words or details in the list.
"use client";
import type { SupportCaseList, SupportCategory } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { ChevronRightIcon, EmptyState, Icon, PageBody, Panel, SupportIcon, ViewPanel, ViewTabs } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { CaseState } from "./CaseState.tsx";
import { SUPPORT_CATEGORIES, SUPPORT_VIEWS, type SupportView } from "./views.ts";

const REFRESH_MS = 30_000;
interface Props { readonly view: SupportView; readonly category: SupportCategory | null; readonly list: SupportCaseList; readonly theme: "light" | "dark" | "system" }

export function SupportInbox({ view, category, list, theme }: Props) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);
  const go = (v: string, c: string | null) => router.push(`/admin/support?${new URLSearchParams({ view: v, ...(c ? { category: c } : {}) }).toString()}`);
  return (
    <>
      <AdminHeader title={t("tools.support.title")} theme={theme} />
      <PageBody>
        <div className="flex flex-col gap-1.5 sm:max-w-64">
          <label htmlFor="support-kind" className="text-sm font-medium text-ink">{t("tools.support.kind")}</label>
          <select id="support-kind" value={category ?? ""} onChange={(e) => go(view, e.target.value || null)} className="min-h-11 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink">
            <option value="">{t("tools.support.allKinds")}</option>
            {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{t(`tools.support.category.${c}`)}</option>)}
          </select>
        </div>
        <ViewTabs label={t("tools.support.title")} value={view} onValueChange={(v) => go(v, category)}
          tabs={SUPPORT_VIEWS.map((v) => ({ value: v, label: t(`tools.support.views.${v}`), ...(v === view ? { count: list.cases.length } : {}) }))}>
          <ViewPanel value={view} className="pt-6 outline-none">
            <Panel bodyClassName="p-0">
              {list.cases.length === 0 ? <EmptyState icon={SupportIcon} title={t("tools.support.empty")} body={t("tools.support.emptyBody")} /> : (
                <ul className="divide-y divide-line">
                  {list.cases.map((c) => (
                    <li key={c.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 py-4 sm:-mx-3 sm:rounded-sm sm:px-3 hover:bg-sunken">
                      <div className="min-w-0 flex-1 basis-56">
                        <Link href={`/admin/support/${c.id}`} className="text-[15px] font-medium text-ink outline-none after:absolute after:inset-0 focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-focus">{t(`tools.support.category.${c.category}`)}</Link>
                        <p className="truncate text-sm text-ink-subtle">{c.short_code ?? t("admin.exceptions.noOrder")} · {c.store_name ?? t("tools.support.noStore")}</p>
                      </div>
                      <p className="m-tnum text-sm text-ink-muted">{t("tools.support.opened", { time: formatScheduled(c.created_at, locale, ADMIN_TIME_ZONE) })}</p>
                      <CaseState c={c} />
                      <span className="w-20 text-sm text-ink-muted">{t(c.assigned_to_me ? "admin.exceptions.mine" : c.assigned ? "admin.exceptions.taken" : "admin.exceptions.free")}</span>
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
