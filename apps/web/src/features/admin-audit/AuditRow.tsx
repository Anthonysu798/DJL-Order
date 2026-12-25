// One change on the audit log (09 §1): when, what, who and from where, why, on what, and the values before and after.
// Values are the system's own words, shown as they were stored.
"use client";
import type { AuditRow as Row } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";
import { namedAction } from "./actions.ts";

function Value({ label, json }: { readonly label: string; readonly json: string | null }) {
  const t = useT();
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-ink">{label}</p>
      {json ? <pre className="mt-1 font-mono text-[13px] leading-relaxed break-all whitespace-pre-wrap text-ink-muted">{json}</pre> : <p className="mt-1 text-sm text-ink-subtle">{t("tools.audit.nothing")}</p>}
    </div>
  );
}

export function AuditRow({ r }: { readonly r: Row }) {
  const t = useT();
  const locale = useLocale();
  const named = namedAction(r.action);
  return (
    <li className="grid gap-x-5 gap-y-1 py-3.5 md:grid-cols-[170px_minmax(0,1fr)]">
      <time dateTime={r.at} className="m-tnum text-sm text-ink-subtle">{formatScheduled(r.at, locale, ADMIN_TIME_ZONE)}</time>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-[15px] break-words text-ink">
          {named ? <span className="font-medium">{t(`tools.audit.actions.${named}`)}</span> : null}
          <span className={named ? "m-code text-sm text-ink-subtle" : "m-code font-medium"}>{r.action}</span>
        </p>
        {/* The address is there for ADMIN only: the API leaves it out for everyone else. */}
        <p className="flex flex-wrap items-baseline gap-x-2 text-[15px] text-ink-subtle">
          <span className="min-w-0 break-all">{r.actor ?? t("tools.audit.system")}</span>
          {r.actor_ip ? <span className="m-code text-sm break-all">{t("tools.audit.fromIp", { ip: r.actor_ip })}</span> : null}
        </p>
        {r.reason ? <p className="max-w-prose text-[15px] break-words whitespace-pre-wrap text-ink">{r.reason}</p> : null}
        <p className="m-code text-sm break-all text-ink-subtle">{r.target_kind}{r.target_id ? ` ${r.target_id}` : ""}</p>
        <details className="group">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink">{t("tools.audit.show")}<span className="sr-only"> {r.action} {r.id}</span></summary>
          <div className="grid gap-4 rounded-sm bg-sunken p-4 sm:grid-cols-2"><Value label={t("tools.audit.before")} json={r.before} /><Value label={t("tools.audit.after")} json={r.after} /></div>
          <p className="m-code mt-2 text-sm break-all text-ink-subtle">{t("tools.audit.request", { id: r.request_id })}</p>
        </details>
      </div>
    </li>
  );
}
