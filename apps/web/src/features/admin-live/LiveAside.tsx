// Beside the stores: what is broken, how deliveries go, what someone turned off.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Panel } from "@maple/ui";
import Link from "next/link";
import { useAdminRole } from "../admin-shell/index.ts";
import { switchName } from "../admin-switches/index.ts";

const ROW = "flex items-baseline justify-between gap-3 py-2.5 text-[15px]";
const LINK = "inline-flex min-h-11 items-center text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink";

export function OpenProblems({ rows }: { readonly rows: LiveNumbers["exceptions"] }) {
  const t = useT();
  return (
    <Panel title={t("tools.live.problems")} bodyClassName="pb-3">
      {rows.length === 0 ? <p className="pb-2 text-sm text-ink-subtle">{t("tools.live.noProblems")}</p> : (
        <>
          <ul className="divide-y divide-line">
            {rows.map((x) => (
              <li key={x.type} className={ROW}>
                <span className="min-w-0 text-ink">{t(`admin.exceptions.type.${x.type}`)}
                  {x.overdue ? <span className="block text-sm font-medium text-danger">{t("tools.live.overdue", { quantity: x.overdue })}</span> : null}</span>
                <span className="m-tnum font-display font-medium text-ink">{x.open}</span>
              </li>
            ))}
          </ul>
          <Link href="/admin/exceptions" className={LINK}>{t("admin.exceptions.title")}</Link>
        </>
      )}
    </Panel>
  );
}

export function DeliveryCounts({ d }: { readonly d: LiveNumbers["deliveries"] }) {
  const t = useT();
  const rows = [["underWay", d.open, false], ["noCourier", d.no_courier, true], ["late", d.late, true]] as const;
  return (
    <Panel title={t("tools.live.deliveries")} bodyClassName="pb-3">
      <dl className="divide-y divide-line">
        {rows.map(([k, n, bad]) => (
          <div key={k} className={ROW}><dt className="text-ink-muted">{t(`tools.live.${k}`)}</dt><dd className={`m-tnum font-display font-medium ${bad && n ? "text-danger" : "text-ink"}`}>{n}</dd></div>
        ))}
      </dl>
    </Panel>
  );
}

export function TurnedOff({ rows }: { readonly rows: LiveNumbers["switches_off"] }) {
  const t = useT();
  const role = useAdminRole();
  return (
    <Panel title={t("tools.live.off")} bodyClassName="pb-3">
      {rows.length === 0 ? <p className="pb-2 text-sm text-ink-subtle">{t("tools.live.allOn")}</p> : (
        <ul className="divide-y divide-line">
          {rows.map((s) => (
            <li key={`${s.key}:${s.scope}`} className={ROW}>
              <span className="min-w-0 text-ink">{t(`admin.switches.key.${switchName(s.key)}`)}</span>
              <span className="text-right text-sm text-ink-muted">{s.scope === "*" ? t("admin.switches.scopes.GLOBAL") : s.scope}</span>
            </li>
          ))}
        </ul>
      )}
      {role === "OPS" || role === "ADMIN" ? <Link href="/admin/switches" className={LINK}>{t("admin.switches.title")}</Link> : null}
    </Panel>
  );
}
