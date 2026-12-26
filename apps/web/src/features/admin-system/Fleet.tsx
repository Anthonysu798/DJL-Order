// Every running instance, by service (09 §11a): whether it still reports, the commit it runs, and three small histories
// of the last hour. Read from the database, so every API instance answers with the same list. A service with nothing
// reporting says so in red; two commits at once say that a deploy may be half way.
"use client";
import type { FleetInstance, SystemHealth } from "@maple/contracts";
import { formatCount, formatList, formatPercent, useLocale, useT } from "@maple/i18n";
import { Banner, Panel, StatusChip } from "@maple/ui";
import { formatBytes, formatSpan } from "./amounts.ts";
import { buildsOf, byService, range, shortId, trendsOf, type ServiceGroup } from "./fleetView.ts";
import { HourLine } from "./HourLine.tsx";

interface TrendProps { readonly label: string; readonly values: readonly number[]; readonly show: (value: number) => string; readonly instance: FleetInstance; readonly end: string }

/** One figure: the latest, and the hour behind it. Grey once the instance is silent: it is not how things are now. */
function Trend({ label, values, show, instance, end }: TrendProps) {
  const t = useT();
  const r = range(values);
  const live = instance.status === "FRESH";
  const points = instance.history.map((s, i) => ({ at: s.at, interval_s: s.interval_s, value: values[i] ?? 0 }));
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="grow text-sm text-pretty text-ink-subtle">{label}</dt>
      <dd className={`m-tnum mt-1 truncate font-display text-xl leading-7 font-medium ${live ? "text-ink" : "text-ink-subtle"}`}>{show(r.now)}</dd>
      <dd className="mt-1"><HourLine points={points} end={end} live={live} summary={t("systemFleet.trend", { what: label, low: show(r.low), high: show(r.high), now: show(r.now) })} /></dd>
    </div>
  );
}

function Instance({ instance: i, answered, end }: { readonly instance: FleetInstance; readonly answered: boolean; readonly end: string }) {
  const t = useT();
  const locale = useLocale();
  const trends = trendsOf(i);
  const fresh = i.status === "FRESH";
  const up = Math.max(0, Math.floor((new Date(i.last_sample_at).getTime() - new Date(i.started_at).getTime()) / 1_000));
  const worker = i.service === "worker";
  return (
    <li className="flex flex-col gap-3 py-4 last:pb-0" data-status={i.status}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <StatusChip tone={fresh ? "success" : "neutral"}>{fresh ? t("systemFleet.status.FRESH") : t("systemFleet.status.STALE", { age: formatSpan(i.age_s, locale) })}</StatusChip>
        <span><span className="sr-only">{t("systemFleet.instance", { id: shortId(i.instance_id) })}</span><span aria-hidden className="m-code text-ink">{shortId(i.instance_id)}</span></span>
        <span className="text-ink-subtle">{t("systemFleet.build")} <span className="m-code text-ink">{i.version}</span></span>
        <span className="m-tnum text-ink-subtle">{t("systemFleet.up", { span: formatSpan(up, locale) })}</span>
        {answered ? <span className="text-ink-subtle">{t("systemFleet.answered")}</span> : null}
      </div>
      <dl className="grid grid-cols-3 gap-3 sm:max-w-xl sm:gap-6">
        <Trend instance={i} end={end} label={t(worker ? "systemFleet.chart.jobs" : "systemFleet.chart.requests")} values={trends.traffic} show={(v) => formatCount(v, locale)} />
        <Trend instance={i} end={end} label={t("systemFleet.chart.cpu")} values={trends.cpu} show={(v) => formatPercent(v / 100, locale, 1)} />
        <Trend instance={i} end={end} label={t("systemFleet.chart.memory")} values={trends.memory} show={(v) => formatBytes(v, locale)} />
      </dl>
      {trends.errors > 0 ? <p className="text-sm font-medium text-danger">{t(worker ? "systemFleet.failed" : "systemFleet.errors", { quantity: trends.errors })}</p> : null}
    </li>
  );
}

function Service({ group, answeredBy, end }: { readonly group: ServiceGroup; readonly answeredBy: string | null; readonly end: string }) {
  const t = useT();
  const name = t(`systemFleet.service.${group.service}`);
  return (
    <section aria-label={name}>
      <h3 className="flex items-baseline justify-between gap-3 border-b border-line pb-2 text-[15px] font-medium text-ink">
        {name}
        <span className="m-tnum text-sm font-normal text-ink-subtle">{t("systemFleet.reporting", { quantity: group.reporting })}</span>
      </h3>
      {group.reporting === 0 ? <p className="pt-3 text-sm font-medium text-danger">{t(group.instances.length ? "systemFleet.silent" : "systemFleet.none")}</p> : null}
      {group.instances.length ? (
        <ul className="divide-y divide-line">
          {group.instances.map((i) => <Instance key={i.instance_id} instance={i} answered={i.instance_id === answeredBy} end={end} />)}
        </ul>
      ) : null}
    </section>
  );
}

export function Fleet({ health }: { readonly health: SystemHealth }) {
  const t = useT();
  const locale = useLocale();
  // While a deploy is half done this page can be newer than the API that answers it.
  const fleet = health.fleet as SystemHealth["fleet"] | undefined;
  if (!fleet) return null;
  const { instances } = fleet;
  const builds = buildsOf(instances);
  const list = formatList(builds.map((b) => t("systemFleet.builds.on", { version: b.version, quantity: b.instances })), locale);
  return (
    <Panel title={t("systemFleet.title")} description={t("systemFleet.hint")} bodyClassName="flex flex-col gap-6">
      {builds.length > 1 ? <Banner tone="warning">{t("systemFleet.builds.mixed", { quantity: builds.length, list })}</Banner> : null}
      {builds.length === 1 && builds[0] ? <p className="text-sm text-ink-subtle">{t("systemFleet.builds.one", { version: builds[0].version })}</p> : null}
      {byService(instances).map((group) => <Service key={group.service} group={group} answeredBy={health.instance_id} end={fleet.as_of} />)}
    </Panel>
  );
}
