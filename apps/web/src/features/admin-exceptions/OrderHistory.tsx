// Every recorded step of one order (specs/09 §5), with what the customer reported; their contact details stay hidden until asked for with a reason. States are the system's own words so
// they match logs and Stripe.
"use client";
import type { OrderTimeline } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { PageBody, Panel, StatusChip } from "@maple/ui";
import Link from "next/link";
import { CustomerContact } from "./CustomerContact.tsx";
import { CustomerReports } from "./CustomerReports.tsx";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { StaffRefunds } from "../refunds/index.ts";

export function OrderHistory({ order }: { readonly order: OrderTimeline }) {
  const t = useT();
  const locale = useLocale();
  const states = [["fulfillment", order.fulfillment_status], ["payment", order.payment_status], ["pos", order.pos_status], ["refund", order.refund_status]] as const;
  const money = [["total", order.total_cents], ["captured", order.captured_cents], ["refunded", order.refunded_cents]] as const;
  return (
    <>
      <AdminHeader title={t("admin.order.title", { code: order.short_code })} subtitle={order.store_name} />
      <PageBody>
        <Link href="/admin/exceptions" className="-mt-2 inline-flex min-h-11 w-fit items-center text-[15px] text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink">{t("admin.order.back")}</Link>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex flex-col gap-6">
            {order.reports.length > 0 ? <CustomerReports reports={order.reports} /> : null}
            <Panel title={t("admin.order.events")}>
              {order.events.length === 0 ? <p className="text-sm text-ink-subtle">{t("admin.order.noEvents")}</p> : (
                <ol className="-my-3 divide-y divide-line">
                  {order.events.map((e, i) => (
                    <li key={i} className="grid gap-x-4 gap-y-0.5 py-3 sm:grid-cols-[190px_minmax(0,1fr)]">
                      <time dateTime={e.at} className="m-tnum text-sm text-ink-subtle">{formatScheduled(e.at, locale, ADMIN_TIME_ZONE)}</time>
                      <span className="min-w-0 text-[15px] break-words text-ink">{e.type}
                        <span className="block text-sm text-ink-muted">{[e.from && e.to ? `${e.from} → ${e.to}` : e.to, e.actor_kind].filter(Boolean).join(" · ")}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </div>
          <div className="flex flex-col gap-6">
            <Panel>
              {order.livemode ? null : <div className="mb-3"><StatusChip>{t("admin.order.test")}</StatusChip></div>}
              <dl className="flex flex-col gap-3">
                {states.map(([k, v]) => <div key={k} className="flex items-center justify-between gap-3 text-[15px]"><dt className="text-ink-subtle">{t(`admin.order.${k}`)}</dt><dd className="text-ink">{v}</dd></div>)}
                {money.map(([k, v]) => <div key={k} className="flex items-center justify-between gap-3 text-[15px]"><dt className="text-ink-subtle">{t(`admin.order.${k}`)}</dt><dd className="m-tnum font-display font-medium text-ink">{formatCents(v, locale)}</dd></div>)}
                {order.own_bill ? <div className="flex items-center justify-between gap-3 text-[15px]"><dt className="text-ink-subtle">{t("couriers.bill.staff")}</dt><dd className="text-right text-ink">{t("couriers.bill.staffRestaurant", { company: t(`couriers.company.${order.own_bill.company}`) })}</dd></div> : null}
                {order.own_bill ? <div className="flex items-center justify-between gap-3 text-[15px]"><dt className="text-ink-subtle">{t("couriers.bill.staffExtra")}</dt><dd className="m-tnum font-display font-medium text-ink">{formatCents(order.own_bill.extra_cents, locale)}</dd></div> : null}
              </dl>
            </Panel>
            <StaffRefunds orderId={order.order_id} />
            <CustomerContact order={order} />
          </div>
        </div>
      </PageBody>
    </>
  );
}
