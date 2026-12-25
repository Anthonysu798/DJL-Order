// Under the funnel: why invitations ended without a credit, and who brings people in. Plain lists of counts, so the chart
// above stays the only picture. An inviter is a place in the list; the people themselves are shown where an invitation is checked.
"use client";
import { FUNNEL_INVITERS_MIN, type ReferralFunnel } from "@maple/contracts";
import { formatCount, formatPercent, useLocale, useT } from "@maple/i18n";

const HEAD = "py-2 pl-3 text-right text-sm font-normal text-ink-subtle first:pl-0 first:text-left";
const CELL = "py-2 pl-3 text-right first:pl-0 first:text-left";

function Reasons({ refused }: { readonly refused: ReferralFunnel["refused"] }) {
  const t = useT();
  const locale = useLocale();
  return (
    <section aria-labelledby="funnel-reasons" className="min-w-0">
      <h3 id="funnel-reasons" className="text-[15px] font-medium text-ink">{t("referralFunnel.refused.title")}</h3>
      {refused.length === 0 ? <p className="mt-3 text-sm text-ink-subtle">{t("referralFunnel.refused.none")}</p> : (
        <dl className="mt-1 divide-y divide-line">
          {refused.map((r) => (
            <div key={r.reason} className="flex items-baseline justify-between gap-4 py-2 text-[15px]"><dt className="min-w-0 break-words text-ink">{t(`referralFunnel.refused.reason.${r.reason}`)}</dt><dd className="m-tnum text-ink">{formatCount(r.count, locale)}</dd></div>
          ))}
        </dl>
      )}
    </section>
  );
}

function Inviters({ inviters }: { readonly inviters: ReferralFunnel["inviters"] }) {
  const t = useT();
  const locale = useLocale();
  const n = (count: number) => formatCount(count, locale);
  const columns = ["place", "joined", "counted", "paid", "refused", "share"] as const;
  return (
    <section aria-labelledby="funnel-inviters" className="min-w-0">
      <h3 id="funnel-inviters" className="text-[15px] font-medium text-ink">{t("referralFunnel.inviters.title")}</h3>
      <p className="mt-1 text-sm text-ink-subtle">{t("referralFunnel.inviters.hint")}</p>
      <p className="mt-3 text-[15px] text-ink">{t("referralFunnel.inviters.summary", { total: inviters.total, single: n(inviters.one), some: n(inviters.few), lots: n(inviters.many) })}</p>
      {inviters.top.length === 0 ? <p className="mt-3 text-sm text-ink-subtle">{t("referralFunnel.inviters.few", { min: FUNNEL_INVITERS_MIN })}</p> : (
        <div className="mt-2 overflow-x-auto" role="group" aria-labelledby="funnel-inviters" tabIndex={0}>
          <table className="m-tnum w-full min-w-[420px] border-collapse text-[15px] text-ink">
            <thead><tr className="border-b border-line">{columns.map((c) => <th key={c} scope="col" className={HEAD}>{t(`referralFunnel.inviters.${c}`)}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {inviters.top.map((p) => (
                <tr key={p.rank}>
                  <th scope="row" className={`${CELL} font-normal`}>{n(p.rank)}</th>
                  <td className={CELL}>{n(p.joined)}</td><td className={CELL}>{n(p.counted)}</td><td className={CELL}>{n(p.paid)}</td><td className={CELL}>{n(p.refused)}</td>
                  <td className={CELL}>{formatPercent(p.share_bps / 10_000, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function FunnelTables({ funnel }: { readonly funnel: ReferralFunnel }) {
  return (
    <div className="mt-6 grid items-start gap-x-10 gap-y-6 border-t border-line pt-5 xl:grid-cols-2">
      <Reasons refused={funnel.refused} />
      <Inviters inviters={funnel.inviters} />
    </div>
  );
}
