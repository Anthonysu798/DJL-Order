// How the numbers split: orders by stage as one bar, today's carts by where they came from, open problems by kind.
// One ink, in steps: the further along an order is, the darker its part of the bar.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { Panel } from "@maple/ui";
import Link from "next/link";
import { CHANNELS } from "../admin-live/index.ts";

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] as const;
const SHADE = ["18%", "36%", "55%", "76%", "100%"] as const;
const shade = (i: number) => ({ background: `color-mix(in srgb, var(--m-ink) ${SHADE[i] ?? "100%"}, var(--m-surface))` });
const LINK = "inline-flex min-h-9 items-center text-sm font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink pointer-coarse:min-h-11";
/** A thin bar for one row of a list; never shorter than a sliver when the value is not zero. */
function Bar({ part, of, tone = "ink" }: { readonly part: number; readonly of: number; readonly tone?: "ink" | "danger" }) {
  const width = of > 0 && part > 0 ? Math.max(2, Math.round((part / of) * 100)) : 0;
  return <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-fill"><span className={`block h-full rounded-full ${tone === "danger" ? "bg-danger" : "bg-ink"}`} style={{ width: `${width}%` }} /></span>;
}

export function StageBar({ stages }: { readonly stages: LiveNumbers["stages"] }) {
  const t = useT();
  const locale = useLocale();
  const total = STAGES.reduce((n, k) => n + stages[k], 0);
  return (
    <Panel title={t("staffConsole.overview.stages.title")} description={t("staffConsole.overview.stages.hint")} actions={<Link href="/admin/live" className={LINK}>{t("tools.live.title")}</Link>}>
      {total === 0 ? <p className="text-sm text-ink-subtle">{t("staffConsole.overview.stages.none")}</p> : (
        <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full">
          {STAGES.map((k, i) => stages[k] > 0 ? <span key={k} style={{ ...shade(i), flexGrow: stages[k] }} className="min-w-1.5 basis-0" /> : null)}
        </div>
      )}
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
        {STAGES.map((k, i) => (
          <div key={k} className="min-w-0">
            <dt className="flex items-center gap-2 text-sm text-ink-subtle"><span aria-hidden className="size-2 shrink-0 rounded-full" style={shade(i)} /><span className="truncate">{t(`tools.live.stage.${k}`)}</span></dt>
            <dd className="m-tnum mt-1 font-display text-2xl leading-8 font-medium text-ink">{formatCount(stages[k], locale)}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export function ChannelBars({ channels }: { readonly channels: LiveNumbers["channels"] }) {
  const t = useT();
  const locale = useLocale();
  const most = Math.max(1, ...channels.map((c) => c.carts));
  const name = (c: string) => { const known = CHANNELS.find((k) => k === c); return known ? t(`board.channel.${known}`) : c; };
  const steps = [["carts", "tools.live.carts"], ["checkouts", "tools.live.checkouts"], ["orders", "tools.live.orders"]] as const;
  return (
    <Panel title={t("tools.live.channels")} description={t("tools.live.channelsHint")}>
      {channels.length === 0 ? <p className="text-sm text-ink-subtle">{t("tools.live.noChannels")}</p> : (
        <ul className="flex flex-col gap-6">
          {channels.map((c) => (
            <li key={c.channel}>
              <p className="text-[15px] font-medium text-ink">{name(c.channel)}</p>
              <dl className="mt-2 grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-2 text-sm">
                {steps.map(([k, label]) => (
                  <div key={k} className="contents">
                    <dt className="truncate text-ink-subtle">{t(label)}</dt>
                    <dd><Bar part={c[k]} of={most} /></dd>
                    <dd className="m-tnum text-right text-ink">{formatCount(c[k], locale)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ProblemBars({ rows }: { readonly rows: LiveNumbers["exceptions"] }) {
  const t = useT();
  const locale = useLocale();
  const sorted = [...rows].sort((a, b) => b.open - a.open).slice(0, 6);
  const most = Math.max(1, ...sorted.map((r) => r.open));
  return (
    <Panel title={t("tools.live.problems")} actions={<Link href="/admin/exceptions" className={LINK}>{t("admin.exceptions.title")}</Link>}>
      {sorted.length === 0 ? <p className="text-sm text-ink-subtle">{t("tools.live.noProblems")}</p> : (
        <ul className="flex flex-col gap-4">
          {sorted.map((r) => (
            <li key={r.type}>
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-ink">{t(`admin.exceptions.type.${r.type}`)}</span>
                <span className="m-tnum shrink-0 text-ink">{formatCount(r.open, locale)}{r.overdue ? <span className="ml-2 font-medium text-danger">{t("tools.live.overdue", { quantity: r.overdue })}</span> : null}</span>
              </p>
              <span className="mt-2 block"><Bar part={r.open} of={most} tone={r.overdue ? "danger" : "ink"} /></span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
