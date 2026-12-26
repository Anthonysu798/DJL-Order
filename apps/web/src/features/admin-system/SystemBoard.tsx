// /admin/system (09 §11a): every running instance and the commit each one runs, then how the API process that answered,
// its machine and the database are doing right now. OPS and ADMIN. The list comes from the database; the figures at the
// top and the panels under the list are for the instance that answered.
"use client";
import type { SystemHealth } from "@maple/contracts";
import { formatClock, formatCount, formatDay, formatPercent, useLocale, useT } from "@maple/i18n";
import { Banner, Meter, PageBody, Panel, type MeterTone } from "@maple/ui";
import { ADMIN_TIME_ZONE, AdminHeader, FigureStrip } from "../admin-shell/index.ts";
import { formatBytes, formatSpan, share } from "./amounts.ts";
import { Fleet } from "./Fleet.tsx";
import { Traffic } from "./Traffic.tsx";
import { useSystemHealth } from "./useSystemHealth.ts";

/** Past three quarters is worth a look, past nine tenths is a problem. */
const toneOf = (ratio: number): MeterTone => (ratio >= 0.9 ? "danger" : ratio >= 0.75 ? "warning" : "neutral");
const SLOW_LOOP_MS = 100;

function Capacity({ h }: { readonly h: SystemHealth }) {
  const t = useT();
  const locale = useLocale();
  const of = (part: string, whole: string) => t("staffConsole.overview.network.of", { part, whole });
  const heap = share(h.memory.heap_used_bytes, h.memory.heap_limit_bytes);
  const machineUsed = h.memory.machine_total_bytes - h.memory.machine_free_bytes;
  const machine = share(machineUsed, h.memory.machine_total_bytes);
  const conns = share(h.database.connections, h.database.max_connections);
  return (
    <Panel title={t("staffConsole.system.capacity.title")} description={t("staffConsole.system.capacity.hint")} bodyClassName="flex flex-col gap-6">
      <Meter label={t("staffConsole.system.capacity.heap")} value={h.memory.heap_used_bytes} max={h.memory.heap_limit_bytes} tone={toneOf(heap)}
        display={of(formatBytes(h.memory.heap_used_bytes, locale), formatBytes(h.memory.heap_limit_bytes, locale))} />
      <Meter label={t("staffConsole.system.capacity.machine")} value={machineUsed} max={h.memory.machine_total_bytes} tone={toneOf(machine)}
        display={of(formatBytes(machineUsed, locale), formatBytes(h.memory.machine_total_bytes, locale))} />
      {h.disk ? (
        <Meter label={t("staffConsole.system.capacity.disk")} value={h.disk.total_bytes - h.disk.free_bytes} max={h.disk.total_bytes} tone={toneOf(share(h.disk.total_bytes - h.disk.free_bytes, h.disk.total_bytes))}
          display={of(formatBytes(h.disk.total_bytes - h.disk.free_bytes, locale), formatBytes(h.disk.total_bytes, locale))} />
      ) : null}
      <Meter label={t("staffConsole.system.capacity.connections")} value={h.database.connections} max={h.database.max_connections} tone={toneOf(conns)}
        display={of(formatCount(h.database.connections, locale), formatCount(h.database.max_connections, locale))} />
    </Panel>
  );
}

function Running({ h }: { readonly h: SystemHealth }) {
  const t = useT();
  const locale = useLocale();
  const rows: readonly (readonly [string, string, boolean])[] = [
    [t("staffConsole.system.running.version"), h.build.version, true],
    [t("staffConsole.system.running.started"), `${formatDay(h.build.started_at, locale, ADMIN_TIME_ZONE)}, ${formatClock(h.build.started_at, locale, ADMIN_TIME_ZONE)}`, false],
    [t("staffConsole.system.running.uptime"), formatSpan(h.build.uptime_s, locale), false],
    [t("staffConsole.system.running.runtime"), h.build.runtime, true],
    [t("staffConsole.system.running.database"), formatBytes(h.database.size_bytes, locale), false],
    [t("staffConsole.system.running.outbox"), h.outbox.oldest_pending_s === null ? formatCount(h.outbox.pending, locale)
      : t("staffConsole.system.running.outboxOldest", { quantity: formatCount(h.outbox.pending, locale), age: formatSpan(h.outbox.oldest_pending_s, locale) }), false],
  ];
  return (
    <Panel title={t("staffConsole.system.running.title")}>
      <dl className="divide-y divide-line">
        {rows.map(([label, value, code]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2.5 text-sm"><dt className="shrink-0 text-ink-subtle">{label}</dt><dd className={`min-w-0 truncate text-right text-ink ${code ? "m-code" : "m-tnum"}`}>{value}</dd></div>
        ))}
      </dl>
    </Panel>
  );
}

export function SystemBoard({ initial }: { readonly initial: SystemHealth }) {
  const t = useT();
  const locale = useLocale();
  const { health: h, stale } = useSystemHealth(initial);
  const time = formatClock(h.server_time, locale, ADMIN_TIME_ZONE);
  const lastMinute = h.traffic.at(-1)?.requests ?? 0;
  const errors = h.traffic.reduce((n, m) => n + m.errors, 0);
  const heap = share(h.memory.heap_used_bytes, h.memory.heap_limit_bytes);
  return (
    <>
      <AdminHeader title={t("staffConsole.nav.system")} subtitle={t("systemFleet.lead", { time })} />
      <PageBody>
        {stale ? <Banner tone="warning">{t("tools.live.stale", { time })}</Banner> : null}
        <FigureStrip figures={[
          { label: t("staffConsole.system.figures.cpu"), value: formatPercent(h.cpu.process_pct / 100, locale), note: t("staffConsole.system.figures.load", { load: formatCount(h.cpu.load_1m, locale), quantity: h.cpu.cores }) },
          { label: t("staffConsole.system.figures.memory"), value: formatBytes(h.memory.rss_bytes, locale), note: t("staffConsole.system.figures.heap", { share: formatPercent(heap, locale) }), bad: heap >= 0.9 },
          { label: t("staffConsole.system.figures.requests"), value: formatCount(lastMinute, locale), note: errors ? t("staffConsole.system.figures.errors", { quantity: errors }) : t("staffConsole.system.figures.noErrors"), bad: errors > 0 },
          { label: t("staffConsole.system.figures.loop"), value: t("staffConsole.system.figures.ms", { quantity: formatCount(Math.round(h.event_loop.p99_ms), locale) }),
            note: h.event_loop.p99_ms >= SLOW_LOOP_MS ? t("staffConsole.system.figures.loopSlow") : t("staffConsole.system.figures.loopFine"), bad: h.event_loop.p99_ms >= SLOW_LOOP_MS },
        ]} />
        <Fleet health={h} />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="flex min-w-0 flex-col gap-6"><Traffic health={h} /><Capacity h={h} /></div>
          <Running h={h} />
        </div>
        <p className="text-sm text-ink-subtle">{t("systemFleet.scope")}</p>
      </PageBody>
    </>
  );
}
