// The audit log (specs/09 §1): who changed what and why, newest first. Search is a plain form in the address; the download
// takes the same search and is itself recorded. Values are the system's own words, shown as they were stored.
"use client";
import type { AuditPage, AuditRow } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { AuditIcon, Banner, Button, buttonVariants, EmptyState, Field, PageBody, Panel } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { apiFile, saveFile } from "../api/index.ts";
import { auditSearch, FILTERS, type AuditFilters } from "./filters.ts";

function Value({ label, json }: { readonly label: string; readonly json: string | null }) {
  const t = useT();
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-ink">{label}</p>
      {json ? <pre className="mt-1 font-mono text-[13px] leading-relaxed break-all whitespace-pre-wrap text-ink-muted">{json}</pre> : <p className="mt-1 text-sm text-ink-subtle">{t("tools.audit.nothing")}</p>}
    </div>
  );
}

function Row({ r }: { readonly r: AuditRow }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="grid gap-x-5 gap-y-1 py-4 md:grid-cols-[170px_minmax(0,1fr)]">
      <time dateTime={r.at} className="m-tnum text-sm text-ink-subtle">{formatScheduled(r.at, locale, ADMIN_TIME_ZONE)}</time>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-[15px] break-words text-ink"><span className="font-medium">{r.action}</span> <span className="text-ink-muted">{r.actor ?? t("tools.audit.system")}</span></p>
        {r.reason ? <p className="max-w-prose text-[15px] break-words whitespace-pre-wrap text-ink">{r.reason}</p> : null}
        <p className="text-sm break-all text-ink-subtle">{r.target_kind}{r.target_id ? ` ${r.target_id}` : ""}</p>
        <details className="group">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink">{t("tools.audit.show")}<span className="sr-only"> {r.action} {r.id}</span></summary>
          <div className="grid gap-4 rounded-sm bg-sunken p-4 sm:grid-cols-2"><Value label={t("tools.audit.before")} json={r.before} /><Value label={t("tools.audit.after")} json={r.after} /></div>
          <p className="mt-2 text-sm break-all text-ink-subtle">{t("tools.audit.request", { id: r.request_id })}</p>
        </details>
      </div>
    </li>
  );
}

export function AuditLog({ page, filters, theme }: { readonly page: AuditPage; readonly filters: AuditFilters; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const { before, ...search } = filters;
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try { saveFile(await apiFile(`/v1/admin/audit/export${auditSearch(search)}`), "maple-audit.csv"); } catch { setFailed(true); }
    setSaving(false);
  };
  return (
    <>
      <AdminHeader title={t("tools.audit.title")} theme={theme} />
      <PageBody>
        <p className="-mt-1 max-w-prose text-[15px] text-ink-muted">{t("tools.audit.lead")}</p>
        <form action="/admin/audit" className="grid items-start gap-4 sm:grid-cols-3">
          {FILTERS.map((k) => <Field key={k} name={k} label={t(`tools.audit.${k}`)} hint={t(`tools.audit.${k}Hint`)} defaultValue={filters[k] ?? ""} maxLength={60} autoComplete="off" spellCheck={false} />)}
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <Button type="submit" variant="primary">{t("tools.audit.find")}</Button>
            <Button busy={saving} onClick={() => void save()}>{t("tools.audit.export")}</Button>
          </div>
        </form>
        {failed ? <Banner tone="danger">{t("common.states.downloadFailed")}</Banner> : null}
        <Panel bodyClassName="p-0">
          {page.rows.length === 0 ? <EmptyState icon={AuditIcon} title={t("tools.audit.empty")} body={t("tools.audit.emptyBody")} /> : <ol className="divide-y divide-line">{page.rows.map((r) => <Row key={r.id} r={r} />)}</ol>}
        </Panel>
        {before || page.next ? (
          <div className="flex flex-wrap gap-2">
            {before ? <Link href={`/admin/audit${auditSearch(search)}`} className={buttonVariants({ variant: "secondary" })}>{t("tools.audit.newest")}</Link> : null}
            {page.next ? <Link href={`/admin/audit${auditSearch({ ...search, before: page.next })}`} className={buttonVariants({ variant: "secondary" })}>{t("tools.audit.older")}</Link> : null}
          </div>
        ) : null}
      </PageBody>
    </>
  );
}
