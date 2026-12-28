// The register of privacy incidents (10 §5, OPS-R11): record one the day it is noticed, judge the harm, note who was told, close it.
// The api refuses to close one while a question the law asks is open, and says which.
"use client";
import type { IncidentAction, IncidentBody, IncidentRow, Incidents } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Field, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, useAdminAction, type OwnWords } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, ConsoleEmpty } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

type Step = IncidentAction["action"];
const SELECT = "min-h-12 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink";
const SEVERITIES: readonly IncidentRow["severity"][] = ["SEV1", "SEV2", "SEV3"];
const REFUSED: OwnWords = { HARM: "incidents.err.HARM", REGULATOR: "incidents.err.REGULATOR", PEOPLE: "incidents.err.PEOPLE", CLOSED: "incidents.err.CLOSED" };

/** What can still be done, in the order the law asks for it. */
export function stepsOf(r: IncidentRow): readonly Step[] {
  if (r.closed_at) return [];
  const judge: Step[] = r.harm === null ? ["harm_yes", "harm_no"] : [];
  const tell: Step[] = r.harm ? [...(r.regulator_told_at ? [] : ["regulator_told" as const]), ...(r.people_told_at ? [] : ["people_told" as const])] : [];
  return [...(r.personal_info_involved ? judge : []), ...tell, "close"];
}

function Row({ r, onAsk }: { readonly r: IncidentRow; readonly onAsk: (a: Step) => void }) {
  const t = useT();
  const locale = useLocale();
  const day = (at: string) => formatDay(at, locale, ADMIN_TIME_ZONE);
  const harm = !r.personal_info_involved ? "none" : r.harm === null ? "open" : r.harm ? "yes" : "no";
  const facts = [
    t("incidents.noticed", { date: day(r.detected_at) }), r.affected_count === null ? null : t("incidents.people", { count: r.affected_count }),
    r.regulator_told_at ? t("incidents.told.regulator", { date: day(r.regulator_told_at) }) : null, r.people_told_at ? t("incidents.told.people", { date: day(r.people_told_at) }) : null,
    r.closed_at ? t("incidents.closed", { date: day(r.closed_at) }) : null, t("incidents.keep", { date: day(r.keep_until) }),
  ].filter((x) => x !== null);
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-52 whitespace-pre-line break-words text-[15px] text-ink">{r.description}</p>
        <StatusChip tone={r.closed_at ? "neutral" : r.severity === "SEV3" ? "warning" : "danger"}>{t(`incidents.sev.${r.severity}`)}</StatusChip>
      </div>
      <p className={`text-[15px] ${harm === "yes" && !r.closed_at ? "font-medium text-danger" : "text-ink-muted"}`}>{t(`incidents.harm.${harm}`)}</p>
      <p className="text-sm text-ink-subtle">{facts.join(" · ")}</p>
      {r.closed_at ? null : <div className="flex flex-wrap gap-2">{stepsOf(r).map((a) => <Button key={a} variant={a === "close" ? "ghost" : "secondary"} onClick={() => onAsk(a)}>{t(`incidents.do.${a}`)}</Button>)}</div>}
    </li>
  );
}

function Record({ onClose, onChanged }: { readonly onClose: () => void; readonly onChanged: (i: Incidents) => void }) {
  const t = useT();
  const action = useAdminAction();
  const [severity, setSeverity] = useState<IncidentRow["severity"]>("SEV2");
  const [personal, setPersonal] = useState(true);
  const [count, setCount] = useState("");
  const [noticed, setNoticed] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: ADMIN_TIME_ZONE }));
  const people = count.trim() === "" ? null : /^\d{1,7}$/.test(count.trim()) ? Number.parseInt(count, 10) : undefined;
  const send = async (description: string) => {
    // Today means now: noon today may still be ahead, and the api takes nothing from the future.
    const noon = new Date(`${noticed}T12:00:00-05:00`);
    const body: IncidentBody = { detected_at: new Date(Math.min(noon.getTime(), Date.now())).toISOString(), severity, personal_info_involved: personal, affected_count: people ?? null, description };
    onChanged(await apiCall<Incidents>("POST", "/v1/admin/incidents", body));
  };
  return (
    <ConfirmSheet title={t("incidents.addTitle")} effect={t("incidents.addEffect")} confirm={t("incidents.addConfirm")} ask="reason" max={1000} ready={people !== undefined && noticed !== ""} done={t("incidents.done")}
      action={action} onClose={onClose} onConfirm={send}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field type="date" label={t("incidents.when")} max={new Date().toLocaleDateString("en-CA", { timeZone: ADMIN_TIME_ZONE })} value={noticed} onChange={(e) => setNoticed(e.target.value)} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="incident-severity" className="text-sm font-medium text-ink">{t("incidents.severity")}</label>
          <select id="incident-severity" className={SELECT} value={severity} onChange={(e) => setSeverity(SEVERITIES.find((s) => s === e.target.value) ?? "SEV2")}>
            {SEVERITIES.map((s) => <option key={s} value={s}>{t(`incidents.sev.${s}`)}</option>)}
          </select>
        </div>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
        <input type="checkbox" className="size-5 shrink-0 accent-(--m-ink)" checked={personal} onChange={(e) => setPersonal(e.target.checked)} />{t("incidents.personal")}
      </label>
      <Field label={t("incidents.count")} inputMode="numeric" maxLength={7} error={people === undefined ? t("incidents.countWrong") : null} value={count} onChange={(e) => setCount(e.target.value)} />
    </ConfirmSheet>
  );
}

export function IncidentLog({ initial }: { readonly initial: Incidents }) {
  const t = useT();
  const [list, setList] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<{ readonly id: string; readonly step: Step } | null>(null);
  const action = useAdminAction(() => { void apiCall<Incidents>("GET", "/v1/admin/incidents").then(setList).catch(() => undefined); }, REFUSED);
  return (
    <>
      <Panel title={t("incidents.title")} description={t("incidents.lead")} actions={<Button onClick={() => setAdding(true)}>{t("incidents.add")}</Button>}>
        {list.incidents.length === 0 ? <ConsoleEmpty art="ticket" title={t("incidents.empty")} body={t("incidents.emptyBody")} />
          : <ul className="-mt-2 divide-y divide-line">{list.incidents.map((r) => <Row key={r.id} r={r} onAsk={(step) => setAsking({ id: r.id, step })} />)}</ul>}
      </Panel>
      {adding ? <Record onClose={() => setAdding(false)} onChanged={setList} /> : null}
      {asking ? (
        <ConfirmSheet title={t(`incidents.do.${asking.step}`)} effect={t("incidents.effect")} confirm={t(`incidents.do.${asking.step}`)} ask="reason" max={500} done={t("incidents.saved")} action={action}
          onClose={() => setAsking(null)} onConfirm={async (reason) => setList(await apiCall<Incidents>("POST", `/v1/admin/incidents/${asking.id}/actions`, { action: asking.step, reason }))} />
      ) : null}
    </>
  );
}
