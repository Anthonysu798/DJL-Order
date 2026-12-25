// The audit log (specs/09 §1): who changed what and why, newest first. Search is a plain form in the address; the download
// takes the same search, needs a second step at most five minutes old, and is itself recorded.
"use client";
import type { AuditPage } from "@maple/contracts";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { buttonVariants, PageBody, Panel, Sheet } from "@maple/ui";
import Link from "next/link";
import { CodeForm, sayDone, useAdminAction, type OwnWords } from "../admin-actions/index.ts";
import { AdminHeader, ConsoleEmpty, FigureStrip } from "../admin-shell/index.ts";
import { apiFile, saveFile } from "../api/index.ts";
import { AuditRow } from "./AuditRow.tsx";
import { AuditSearch } from "./AuditSearch.tsx";
import { auditSearch, type AuditFilters } from "./filters.ts";

/** Nothing is saved by a download, so the shared words ("check whether the change was saved") would mislead here. */
const EXPORT_WORDS: OwnWords = {
  OFFLINE: "tools.audit.exportErrors.offline", INTERNAL: "tools.audit.exportErrors.failed", RETRYABLE: "tools.audit.exportErrors.failed",
  VALIDATION_FAILED: "tools.audit.exportErrors.invalid", UNAUTHENTICATED: "tools.audit.exportErrors.signedOut",
};

export function AuditLog({ page, filters }: { readonly page: AuditPage; readonly filters: AuditFilters }) {
  const t = useT();
  const locale = useLocale();
  const { before, ...search } = filters;
  const people = new Set(page.rows.flatMap((r) => (r.actor ? [r.actor] : []))).size;
  const figures = [
    { label: t("tools.audit.figures.rows"), value: formatCount(page.rows.length, locale) },
    { label: t("tools.audit.figures.people"), value: formatCount(people, locale) },
    { label: t("tools.audit.figures.system"), value: formatCount(page.rows.filter((r) => !r.actor).length, locale) },
  ];
  // When the API asks for the second step first, the download is kept and starts by itself once the code is accepted.
  const action = useAdminAction(undefined, EXPORT_WORDS);
  const download = async () => saveFile(await apiFile(`/v1/admin/audit/export${auditSearch(search)}`), "maple-audit.csv");
  const said = (ok: boolean) => { if (ok) sayDone(t("tools.audit.saved")); };
  return (
    <>
      <AdminHeader title={t("tools.audit.title")} subtitle={t("tools.audit.lead")} />
      <PageBody>
        <FigureStrip figures={figures} />
        <Panel><AuditSearch filters={filters} saving={action.busy} problem={action.error} onExport={() => void action.run(download).then(said)} /></Panel>
        <Panel title={t("tools.audit.changes")}>
          {page.rows.length === 0 ? <ConsoleEmpty art="ticket" title={t("tools.audit.empty")} body={t("tools.audit.emptyBody")} /> : <ol className="-my-3.5 divide-y divide-line">{page.rows.map((r) => <AuditRow key={r.id} r={r} />)}</ol>}
        </Panel>
        {before || page.next ? (
          <div className="flex flex-wrap gap-2">
            {before ? <Link href={`/admin/audit${auditSearch(search)}`} className={buttonVariants({ variant: "secondary" })}>{t("tools.audit.newest")}</Link> : null}
            {page.next ? <Link href={`/admin/audit${auditSearch({ ...search, before: page.next })}`} className={buttonVariants({ variant: "secondary" })}>{t("tools.audit.older")}</Link> : null}
          </div>
        ) : null}
      </PageBody>
      {action.needsCode ? (
        <Sheet open side="center" onOpenChange={(o) => { if (!o) action.dropCode(); }} title={t("tools.audit.codeTitle")} closeLabel={t("common.actions.close")}>
          <div className="flex flex-col gap-4">
            <p className="text-[15px] text-ink-muted">{t("tools.audit.codeLead")}</p>
            <CodeForm onAccepted={() => void action.afterCode().then(said)} />
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
