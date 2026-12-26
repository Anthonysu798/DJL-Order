// Beside the conversation: which order this is about, what was already reported about it, and a few things worth
// knowing. Where the panel does not fit, a strip under the header says which order it is. Everything shown comes from
// the order's own status and its support thread.
"use client";
import type { TrackedOrderStatus } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { Alert02Icon, ArrowRight01Icon, Clock01Icon, Icon, ImageAdd02Icon, SquareLock02Icon, Store01Icon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import { categoryWord } from "./issueWords.ts";
import { orderProgress } from "./orderProgress.ts";
import type { SupportCase } from "./useSupportThread.ts";

type Order = Pick<TrackedOrderStatus, "store_name" | "short_code" | "stage" | "fulfillment">;
interface OrderProps { readonly order: Order; readonly orderId: string }
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone; // the customer's own clock

function StagePill({ order }: { readonly order: Order }) {
  const t = useT();
  const { label, look } = orderProgress(order);
  return <span className={`hc-pill ${look}`}>{t(`helpChat.order.stage.${label}`)}</span>;
}

/** Narrow screens: one line under the header instead of the panel. */
export function OrderStrip({ order, orderId }: OrderProps) {
  const t = useT();
  return (
    <div className="hc-ctx">
      {order.short_code ? <span className="hc-ctx-t">{t("helpChat.order.aboutOrder")} <b>{order.short_code}</b></span> : <span className="hc-ctx-t"><b>{order.store_name}</b></span>}
      <StagePill order={order} />
      <Link className="hc-un" href={`/o/${orderId}`}>{t("helpChat.order.open")}</Link>
    </div>
  );
}

function OrderCard({ order, orderId }: OrderProps) {
  const t = useT();
  const { segments, step } = orderProgress(order);
  const kind = t(`helpChat.order.kind.${order.fulfillment}`);
  return (
    <div className="hc-card hc-oc">
      <div className="hc-oc-top">
        <span className="hc-oc-lg" aria-hidden="true"><Icon icon={Store01Icon} className="i" /></span>
        <span className="tx"><b>{order.store_name}</b><span>{order.short_code ? `${t("track.orderCode", { code: order.short_code })} · ${kind}` : kind}</span></span>
      </div>
      {segments ? (
        <div className="hc-segs" role="img" aria-label={t("helpChat.order.step", { step, total: segments.length })}>{segments.map((look, i) => <i key={i} className={look || undefined} />)}</div>
      ) : null}
      <div className="hc-oc-ft"><StagePill order={order} /><Link className="hc-lk" href={`/o/${orderId}`}>{t("helpChat.order.open")}<Icon icon={ArrowRight01Icon} className="i s" /></Link></div>
    </div>
  );
}

interface ReportsProps { readonly cases: readonly SupportCase[] | null; readonly sentId: string | null; readonly reference: string | null }

/** Newest first. Only the report sent during this visit has its reference: the thread does not return one. */
function Reports({ cases, sentId, reference }: ReportsProps) {
  const t = useT();
  const locale = useLocale();
  if (cases === null) return <div className="hc-card hc-none" aria-hidden="true"><span className="sk t hc-sk-line" /></div>;
  if (cases.length === 0) return <p className="hc-card hc-none">{t("helpChat.side.none")}</p>;
  return (
    <ul className="hc-card">
      {[...cases].reverse().map((c) => (
        <li key={c.id} className="hc-rq">
          <div><b>{t(`track.issue.category.${categoryWord(c.category)}`)}</b><span>{c.id === sentId && reference ? `${reference} · ` : ""}{formatDay(c.opened_at, locale, zone())}</span></div>
          <span className={c.status === "DONE" ? "hc-st" : "hc-st new"}>{t(`helpChat.side.status.${c.status}`)}</span>
        </li>
      ))}
    </ul>
  );
}

function Tip({ icon, children }: { readonly icon: IconGlyph; readonly children: string }) {
  return <p className="hc-tip"><Icon icon={icon} className="i s" /><span>{children}</span></p>;
}

export interface HelpSideProps extends OrderProps, ReportsProps {}

export function HelpSide({ order, orderId, cases, sentId, reference }: HelpSideProps) {
  const t = useT();
  return (
    <aside className="hc-side" aria-label={t("helpChat.order.about")}>
      <div><h2>{t("helpChat.order.about")}</h2><OrderCard order={order} orderId={orderId} /></div>
      <div><h2>{t("helpChat.side.reports")}</h2><Reports cases={cases} sentId={sentId} reference={reference} /></div>
      <div>
        <h2>{t("helpChat.side.tips")}</h2>
        <Tip icon={SquareLock02Icon}>{t("helpChat.side.tipCard")}</Tip>
        <Tip icon={ImageAdd02Icon}>{t("helpChat.side.tipPhotos")}</Tip>
        <Tip icon={Clock01Icon}>{t("helpChat.side.tipReply")}</Tip>
        <Tip icon={Alert02Icon}>{t("helpChat.side.tipEmergency")}</Tip>
      </div>
    </aside>
  );
}
