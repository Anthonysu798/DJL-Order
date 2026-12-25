// Requests this API process answered, minute by minute for the last hour. Minutes with nothing are drawn as empty, so
// the hour always has sixty columns and a quiet stretch reads as quiet.
"use client";
import type { SystemHealth } from "@maple/contracts";
import { formatClock, formatCount, useLocale, useT } from "@maple/i18n";
import { ColumnChart, Panel } from "@maple/ui";
import { ADMIN_TIME_ZONE } from "../admin-shell/index.ts";

const MINUTE = 60_000;

export function Traffic({ health }: { readonly health: SystemHealth }) {
  const t = useT();
  const locale = useLocale();
  const end = Math.floor(new Date(health.server_time).getTime() / MINUTE);
  const by = new Map(health.traffic.map((m) => [Math.floor(new Date(m.at).getTime() / MINUTE), m]));
  const data = Array.from({ length: 60 }, (_, i) => {
    const minute = end - 59 + i;
    return { label: formatClock(new Date(minute * MINUTE), locale, ADMIN_TIME_ZONE), value: by.get(minute)?.requests ?? 0 };
  });
  const total = health.traffic.reduce((n, m) => n + m.requests, 0);
  const errors = health.traffic.reduce((n, m) => n + m.errors, 0);
  const slow = health.traffic.reduce((n, m) => n + m.slow, 0);
  const facts = [
    [t("staffConsole.system.traffic.total"), formatCount(total, locale), false], [t("staffConsole.system.traffic.errors"), formatCount(errors, locale), errors > 0],
    [t("staffConsole.system.traffic.slow"), formatCount(slow, locale), false],
  ] as const;
  return (
    <Panel title={t("staffConsole.system.traffic.title")} description={t("staffConsole.system.traffic.hint")}>
      <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-2">
        {facts.map(([label, value, bad]) => (
          <div key={label}><dt className="text-sm text-ink-subtle">{label}</dt><dd className={`m-tnum font-display text-2xl leading-8 font-medium ${bad ? "text-danger" : "text-ink"}`}>{value}</dd></div>
        ))}
      </dl>
      <ColumnChart data={data} title={t("staffConsole.system.traffic.title")} valueLabel={t("staffConsole.system.traffic.unit")} highlightIndex={59} tickEvery={10} height={200} />
    </Panel>
  );
}
