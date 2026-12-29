// Privacy requests, soonest due first (PRIV-004/005, EC-200, EC-202). Deletion runs by itself; the row says what it waits
// for. A copy is made here, sent from the support mailbox by a person, then marked as sent.
"use client";
import type { Incidents, PrivacyAction, PrivacyRequestRow, PrivacyRequests } from "@maple/contracts";
import { formatCount, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Field, PageBody, Panel, StatusChip } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmSheet, ListFoot, ListSearch, useAdminAction, useListSearch, type OwnWords } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, ConsoleEmpty, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { IncidentLog } from "./IncidentLog.tsx";
import { PersonalCopy, type Copy } from "./PersonalCopy.tsx";

const isDone = (r: PrivacyRequestRow) => r.status === "COMPLETED" || r.status === "REJECTED";
const WORDS = { export: "show", complete: "complete", reject: "reject" } as const;
const NO_ACCOUNT: OwnWords = { NOT_FOUND: "tools.privacy.noAccount" };

/** Open, late and finished requests, counted from the list on the page. */
function useFigures(rows: readonly PrivacyRequestRow[]): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const open = rows.filter((r) => !isDone(r));
  const late = open.filter((r) => r.overdue).length;
  return [
    { label: t("tools.privacy.figures.open"), value: formatCount(open.length, locale) },
    { label: t("tools.privacy.figures.late"), value: formatCount(late, locale), note: t(late ? "tools.privacy.figures.lateNote" : "tools.privacy.figures.inTime"), bad: late > 0 },
    { label: t("tools.privacy.figures.done"), value: formatCount(rows.length - open.length, locale) },
  ];
}

function Row({ r, onAsk }: { readonly r: PrivacyRequestRow; readonly onAsk: (a: PrivacyAction["action"]) => void }) {
  const t = useT();
  const locale = useLocale();
  const day = (at: string) => formatDay(at, locale, ADMIN_TIME_ZONE);
  const when = r.completed_at ? t("tools.privacy.finished", { date: day(r.completed_at) }) : t(r.overdue ? "tools.privacy.overdue" : "tools.privacy.due", { date: day(r.due_at) });
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-0 flex-1 basis-52">
          <span className="block text-[15px] font-medium text-ink">{t(`tools.privacy.kind.${r.kind}`)}</span>
          <span className="block truncate text-sm text-ink-subtle">{r.email_masked ?? t("tools.privacy.erased")}</span>
        </span>
        <span className={`m-tnum text-sm ${r.overdue && !isDone(r) ? "font-medium text-danger" : "text-ink-subtle"}`}>{when}</span>
        <StatusChip tone={r.status === "COMPLETED" ? "success" : isDone(r) ? "neutral" : "warning"}>{t(`tools.privacy.status.${r.status}`)}</StatusChip>
      </div>
      {isDone(r) ? null : (
        <>
          {r.kind === "DELETION" ? <p className="text-[15px] text-ink-muted">{r.waiting_for ? t(`tools.privacy.waiting.${r.waiting_for}`) : t("tools.privacy.automatic")}</p> : null}
          <div className="flex flex-wrap gap-2">
            {r.kind === "DELETION" ? null : <><Button onClick={() => onAsk("export")}>{t("tools.privacy.show")}</Button><Button onClick={() => onAsk("complete")}>{t("tools.privacy.complete")}</Button></>}
            <Button variant="ghost" onClick={() => onAsk("reject")}>{t("tools.privacy.reject")}</Button>
          </div>
        </>
      )}
    </li>
  );
}

function AddRequest({ onClose, onChanged }: { readonly onClose: () => void; readonly onChanged: (r: PrivacyRequests) => void }) {
  const t = useT();
  const action = useAdminAction(undefined, NO_ACCOUNT);
  const [email, setEmail] = useState("");
  const [left, setLeft] = useState(false);
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  return (
    <ConfirmSheet title={t("tools.privacy.addTitle")} effect={t("tools.privacy.addEffect")} confirm={t("tools.privacy.addConfirm")} ask="reason" max={500} ready={ok} done={t("tools.privacy.did.add")} action={action} onClose={onClose}
      onConfirm={async (reason) => onChanged(await apiCall<PrivacyRequests>("POST", "/v1/admin/privacy-requests", { email: email.trim(), reason }))}>
      <Field type="email" autoComplete="off" label={t("tools.privacy.email")} error={left && !ok ? t("tools.privacy.emailWrong") : null} maxLength={254} value={email} onBlur={() => setLeft(true)} onChange={(e) => setEmail(e.target.value)} />
    </ConfirmSheet>
  );
}

export function PrivacyView({ initial, incidents }: { readonly initial: PrivacyRequests; readonly incidents: Incidents }) {
  const t = useT();
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<{ readonly r: PrivacyRequestRow; readonly action: PrivacyAction["action"] } | null>(null);
  const [copy, setCopy] = useState<{ readonly id: string; readonly data: Copy } | null>(null);
  const reload = async () => { setList(await apiCall<PrivacyRequests>("GET", "/v1/admin/privacy-requests")); router.refresh(); };
  const action = useAdminAction(() => { void reload().catch(() => undefined); });
  const send = async (reason: string) => {
    if (!asking) return;
    const { data } = await apiCall<{ data: Copy }>("POST", `/v1/admin/privacy-requests/${asking.r.id}/actions`, { action: asking.action, reason });
    if (asking.action === "export") setCopy({ id: asking.r.id, data });
    await reload().catch(() => undefined); // the change is made; the list catches up on the next look
  };
  const words = asking ? WORDS[asking.action] : null;
  const figures = useFigures(list.requests);
  const search = useListSearch(list.requests, (r) => [r.email_masked, t(`tools.privacy.kind.${r.kind}`)]);
  return (
    <>
      <AdminHeader title={t("tools.privacy.title")} subtitle={t("tools.privacy.lead")} actions={<Button variant="primary" onClick={() => setAdding(true)}>{t("tools.privacy.add")}</Button>} />
      <PageBody>
        <FigureStrip figures={figures} />
        {copy ? <PersonalCopy id={copy.id} data={copy.data} onHide={() => setCopy(null)} /> : null}
        <Panel title={t("tools.privacy.requests")} {...(list.requests.length > 0 ? { actions: <ListSearch label={t("tools.privacy.search")} value={search.query} onChange={search.setQuery} /> } : {})}>
          {list.requests.length === 0 ? <ConsoleEmpty art="ticket" title={t("tools.privacy.empty")} body={t("tools.privacy.emptyBody")} />
            : <ListFoot search={search}><ul className="-mt-2 divide-y divide-line">{search.shown.map((r) => <Row key={r.id} r={r} onAsk={(a) => setAsking({ r, action: a })} />)}</ul></ListFoot>}
        </Panel>
        <IncidentLog initial={incidents} />
      </PageBody>
      {adding ? <AddRequest onClose={() => setAdding(false)} onChanged={setList} /> : null}
      {asking && words ? (
        <ConfirmSheet title={t(`tools.privacy.${words}Title`)} effect={t(`tools.privacy.${words}Effect`)} confirm={t(`tools.privacy.${words}`)} danger={asking.action === "reject"} ask="reason" max={500} done={t(`tools.privacy.did.${asking.action}`)} action={action}
          onClose={() => setAsking(null)} onConfirm={send} />
      ) : null}
    </>
  );
}
