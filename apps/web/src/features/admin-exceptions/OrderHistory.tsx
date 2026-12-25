// One order for staff (specs/09 §5): what the customer reported and every recorded step on the left; beside them, staying in
// view, where the order and its money stand, refunds, and the customer's contact details, hidden until asked for with a reason.
"use client";
import type { OrderTimeline } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { BackIcon, Icon, PageBody, Panel, StatusChip } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { CustomerContact } from "./CustomerContact.tsx";
import { CustomerReports } from "./CustomerReports.tsx";
import { OrderEvents } from "./OrderEvents.tsx";
import { AdminHeader } from "../admin-shell/index.ts";
import { StaffRefunds } from "../refunds/index.ts";

const SIDE = "flex min-w-0 flex-col gap-6 lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto";

function Fact({ label, children, money = false }: { readonly label: string; readonly children: ReactNode; readonly money?: boolean }) {
  return <div className="flex items-baseline justify-between gap-3 py-2.5 text-[15px]"><dt className="text-ink-subtle">{label}</dt><dd className={money ? "m-tnum text-right font-medium text-ink" : "min-w-0 text-right break-words text-ink"}>{children}</dd></div>;
}

/** Where the order stands. States are the system's own words so they match logs and Stripe; money is what the server sent. */
function Standing({ order }: { readonly order: OrderTimeline }) {
  const t = useT();
  const locale = useLocale();
  const states = [["fulfillment", order.fulfillment_status], ["payment", order.payment_status], ["pos", order.pos_status], ["refund", order.refund_status]] as const;
  const money = [["total", order.total_cents], ["captured", order.captured_cents], ["refunded", order.refunded_cents]] as const;
  return (
    <Panel title={t("admin.order.standing")} {...(order.livemode ? {} : { actions: <StatusChip>{t("admin.order.test")}</StatusChip> })}>
      <dl className="-my-2.5 divide-y divide-line">
        <Fact label={t("admin.order.store")}>{order.store_name}</Fact>
        {states.map(([k, v]) => <Fact key={k} label={t(`admin.order.${k}`)}><span className="m-code">{v}</span></Fact>)}
        {money.map(([k, v]) => <Fact key={k} label={t(`admin.order.${k}`)} money>{formatCents(v, locale)}</Fact>)}
        {order.own_bill ? <Fact label={t("couriers.bill.staff")}>{t("couriers.bill.staffRestaurant", { company: t(`couriers.company.${order.own_bill.company}`) })}</Fact> : null}
        {order.own_bill ? <Fact label={t("couriers.bill.staffExtra")} money>{formatCents(order.own_bill.extra_cents, locale)}</Fact> : null}
      </dl>
    </Panel>
  );
}

export function OrderHistory({ order }: { readonly order: OrderTimeline }) {
  const t = useT();
  return (
    <>
      <AdminHeader title={t("admin.order.title", { code: order.short_code })} subtitle={order.store_name} />
      <PageBody>
        <Link href="/admin/exceptions" className="-mt-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-[15px] text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink"><Icon icon={BackIcon} size={16} />{t("admin.order.back")}</Link>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="flex min-w-0 flex-col gap-6">
            {order.reports.length > 0 ? <CustomerReports reports={order.reports} /> : null}
            <OrderEvents events={order.events} />
          </div>
          <div className={SIDE}>
            <Standing order={order} />
            <StaffRefunds orderId={order.order_id} />
            <CustomerContact order={order} />
          </div>
        </div>
      </PageBody>
    </>
  );
}
