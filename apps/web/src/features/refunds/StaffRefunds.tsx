// Refunds on one order in the staff console (specs/09 §5, ADM-002, ADM-003): refund, approve a colleague's, or cancel an
// order that hasn't left. Over the person's limit the same sheet asks a second person instead of paying.
"use client";
import type { OrderRefunds, RefundRow } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Banner, Button, ChoiceChips, Panel, Skeleton } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmSheet, useAdminAction } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, useAdminRole } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { CourierClaim } from "../store-couriers/index.ts";
import { RefundAmount, RefundFields } from "./RefundFields.tsx";
import { RefundHistory } from "./RefundHistory.tsx";
import { NOTHING_PICKED, REFUND_FAULTS, wantFrom, type RefundFaultChoice, type RefundPick, type RefundReasonChoice } from "./refundModel.ts";
import { useRefundPreview, useRefunds, type RefundPath } from "./useRefunds.ts";

const NOTE_MAX = 500;
type Open = { readonly kind: "refund" } | { readonly kind: "cancel" } | { readonly kind: "decide"; readonly refund: RefundRow; readonly approve: boolean };

export function StaffRefunds({ orderId }: { readonly orderId: string }) {
  const t = useT();
  const locale = useLocale();
  const role = useAdminRole();
  const router = useRouter();
  const path: RefundPath = `/v1/admin/orders/${orderId}/refunds`;
  const { state, reload, replace } = useRefunds(path);
  const action = useAdminAction(reload);
  const [open, setOpen] = useState<Open | null>(null);
  if (state.kind !== "ready") {
    return <Panel title={t("refund.history")}>{state.kind === "loading" ? <Skeleton className="h-20 w-full" />
      : <Banner tone="danger" action={<Button size="sm" onClick={reload}>{t("common.actions.retry")}</Button>}>{t("refund.loadFailed")}</Banner>}</Panel>;
  }
  const order = state.order;
  const post = async (to: `/v1/${string}`, body: object) => { replace(await apiCall<OrderRefunds>("POST", to, body)); router.refresh(); };
  const waiting = order.refunds.some((r) => r.status === "REQUESTED");
  const decide = (r: RefundRow) => (r.status !== "REQUESTED" ? null : (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-ink-muted">{t(r.mine ? "refund.staff.mine" : "refund.staff.asked")}</p>
      <div className="flex flex-wrap gap-2">
        {r.may_approve ? <Button variant="primary" onClick={() => setOpen({ kind: "decide", refund: r, approve: true })}>{t("refund.staff.approve")}</Button> : null}
        <Button onClick={() => setOpen({ kind: "decide", refund: r, approve: false })}>{t("refund.staff.refuse")}</Button>
      </div>
    </div>
  ));
  const verb = open?.kind === "decide" ? (open.approve ? "approve" as const : "refuse" as const) : "approve";
  return (
    <Panel title={t("refund.history")}>
      <div className="flex flex-col gap-5">
        <CourierClaim claim={order.courier_claim} />
        <RefundHistory refunds={order.refunds} timeZone={ADMIN_TIME_ZONE} actions={decide} />
        {order.blocked ? <p className="text-sm text-ink-muted">{t(`refund.blocked.${order.blocked}`)}</p> : <p className="m-tnum text-sm text-ink-muted">{t("refund.left")}: {formatCents(order.left_cents, locale)}</p>}
        <div className="flex flex-wrap gap-2">
          {order.blocked || waiting ? null : <Button onClick={() => setOpen({ kind: "refund" })}>{t("refund.open")}</Button>}
          {order.can_cancel && role !== "FINANCE" ? <Button variant="danger" onClick={() => setOpen({ kind: "cancel" })}>{t("refund.staff.cancel")}</Button> : null}
        </div>
      </div>
      {open?.kind === "refund" ? <NewRefund order={order} path={path} action={action} onClose={() => setOpen(null)} onSend={(body) => post(path, body)} /> : null}
      {open?.kind === "cancel" ? (
        <ConfirmSheet title={t("refund.staff.cancel")} effect={t("refund.staff.cancelEffect")} confirm={t("refund.cancel.confirm", { amount: formatCents(order.left_cents, locale) })} danger ask="reason" max={NOTE_MAX}
          action={action} onClose={() => setOpen(null)} onConfirm={(note) => post(`/v1/admin/orders/${orderId}/cancel`, { expected_version: order.version, note })} />
      ) : null}
      {open?.kind === "decide" ? (
        <ConfirmSheet title={t(`refund.staff.${verb}Title`, { amount: formatCents(open.refund.amount_cents, locale) })} effect={t(`refund.staff.${verb}Effect`)} confirm={t(`refund.staff.${verb}`)} ask="reason" max={NOTE_MAX}
          action={action} onClose={() => setOpen(null)} onConfirm={(note) => post(`${path}/${open.refund.refund_id}/decision`, { approve: open.approve, note })} />
      ) : null}
    </Panel>
  );
}

function NewRefund({ order, path, action, onClose, onSend }: {
  readonly order: OrderRefunds; readonly path: RefundPath; readonly action: ReturnType<typeof useAdminAction>; readonly onClose: () => void; readonly onSend: (body: object) => Promise<void>;
}) {
  const t = useT();
  const locale = useLocale();
  const [pick, setPick] = useState<RefundPick>(NOTHING_PICKED);
  const [reason, setReason] = useState<RefundReasonChoice | null>(null);
  const [fault, setFault] = useState<RefundFaultChoice | null>(null);
  const want = wantFrom(pick, order);
  const priced = useRefundPreview(path, want, order.version, fault ?? undefined);
  const ready = priced.kind === "ready" ? priced.preview : null;
  const second = ready?.decision === "SECOND_PERSON";
  return (
    <ConfirmSheet title={t("refund.open")} effect={t(order.courier_claim ? "couriers.staffEffect" : "refund.staff.effect")} ask="reason" max={NOTE_MAX} action={action} ready={ready !== null && reason !== null && fault !== null} onClose={onClose}
      confirm={!ready ? t("refund.open") : second ? t("refund.staff.ask") : t("refund.confirm", { amount: formatCents(ready.amount_cents, locale) })}
      onConfirm={(note) => onSend({ expected_version: order.version, want, reason, fault, note })}>
      <RefundFields order={order} pick={pick} reason={reason} disabled={action.busy} onPick={setPick} onReason={setReason} />
      <ChoiceChips label={t("refund.staff.fault")} choices={REFUND_FAULTS.map((f) => ({ value: f, label: t(`refund.staff.faults.${f}`) }))} value={fault} disabled={action.busy} onChange={setFault} />
      <RefundAmount priced={priced} />
      {second ? <Banner tone="warning">{t("refund.staff.second")}</Banner> : null}
    </ConfirmSheet>
  );
}
