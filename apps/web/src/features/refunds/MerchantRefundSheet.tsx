// The restaurant's refund sheet (specs/08 §4.4, §9): pick what, see the exact amount, confirm with the amount on the
// button. While the food hasn't left, "Can't make this order" cancels it and refunds everything.
"use client";
import type { OrderRefunds } from "@maple/contracts";
import { formatCents, useLocale, useT, type MessageKey } from "@maple/i18n";
import { Banner, Button, ChoiceChips, EmptyState, Sheet, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { CourierClaim } from "../store-couriers/index.ts";
import { RefundAmount, RefundFields } from "./RefundFields.tsx";
import { RefundHistory } from "./RefundHistory.tsx";
import { NOTHING_PICKED, wantFrom, type RefundPick, type RefundReasonChoice } from "./refundModel.ts";
import { useMerchantRefund, type CannotReason, type RefundProblem } from "./useMerchantRefund.ts";
import { useRefundPreview, useRefunds, type RefundPath } from "./useRefunds.ts";

const PROBLEM: Record<RefundProblem, MessageKey> = {
  signIn: "refund.signIn", changed: "refund.changed", refused: "refund.refused", owner: "refund.owner", offline: "common.states.offline", failed: "shell.errors.actionFailed",
};
const CANNOT = ["ITEM_UNAVAILABLE", "STORE_CLOSED", "OTHER"] as const satisfies readonly CannotReason[];

function Problem({ kind }: { readonly kind: RefundProblem | null }) {
  const t = useT();
  if (!kind) return null;
  return (
    <Banner tone={kind === "changed" || kind === "refused" ? "info" : "danger"}
      action={kind === "signIn" ? <Link href="/sign-in?next=/m/orders" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{t("refund.signInLink")}</Link> : undefined}>
      {t(PROBLEM[kind])}
    </Banner>
  );
}

export interface MerchantRefundSheetProps {
  readonly orderId: string;
  readonly code: string;
  readonly timeZone: string;
  readonly onClose: () => void;
  readonly onChanged: () => void;
}

export function MerchantRefundSheet(props: MerchantRefundSheetProps) {
  const { orderId, code, onClose } = props;
  const t = useT();
  const path: RefundPath = `/v1/merchant/orders/${orderId}/refunds`;
  const { state, reload, replace } = useRefunds(path);
  const frame = { title: t("refund.title", { code }), closeLabel: t("common.actions.close"), onOpenChange: (o: boolean) => { if (!o) onClose(); } };
  if (state.kind === "ready") return <Ready {...props} path={path} order={state.order} reload={reload} replace={replace} />;
  return (
    <Sheet open {...frame}>
      {state.kind === "loading"
        ? <div className="flex flex-col gap-3" aria-busy><p className="sr-only" role="status">{t("refund.load")}</p>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        : <EmptyState title={t("refund.loadFailed")} action={<Button onClick={reload}>{t("common.actions.retry")}</Button>} />}
    </Sheet>
  );
}

interface ReadyProps extends MerchantRefundSheetProps { readonly path: RefundPath; readonly order: OrderRefunds; readonly reload: () => void; readonly replace: (o: OrderRefunds) => void }

function Ready({ orderId, code, timeZone, onClose, onChanged, path, order, reload, replace }: ReadyProps) {
  const t = useT();
  const locale = useLocale();
  const [pick, setPick] = useState<RefundPick>(NOTHING_PICKED);
  const [reason, setReason] = useState<RefundReasonChoice | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const send = useMerchantRefund(orderId, () => { reload(); onChanged(); });
  const want = order.blocked ? null : wantFrom(pick, order);
  const priced = useRefundPreview(path, want, order.version);
  const amount = priced.kind === "ready" ? priced.preview.amount_cents : null;
  const overLimit = priced.kind === "ready" && priced.preview.decision === "OWNER";

  if (canceling) return <CancelOrder code={code} order={order} send={send} onBack={() => { send.clear(); setCanceling(false); }} onClose={onClose} onDone={() => { onChanged(); onClose(); }} />;
  const confirm = async () => {
    if (!want || !reason || amount === null) return;
    const next = await send.refund(order.version, want, reason);
    if (!next) return;
    replace(next);
    setPick(NOTHING_PICKED);
    setSent(amount);
    onChanged();
  };
  return (
    <Sheet busy={send.busy} open onOpenChange={(o) => !o && onClose()} title={t("refund.title", { code })} closeLabel={t("common.actions.close")}
      footer={order.blocked ? undefined : <>
        <Button variant="ghost" disabled={send.busy} onClick={onClose}>{t("common.actions.close")}</Button>
        <Button variant="primary" size="lg" busy={send.busy} disabled={amount === null || !reason || overLimit} onClick={() => void confirm()}>
          {amount === null ? t("refund.open") : t("refund.confirm", { amount: formatCents(amount, locale) })}
        </Button>
      </>}>
      <div className="flex flex-col gap-6">
        {sent !== null ? <Banner tone="info">{t("refund.sent", { amount: formatCents(sent, locale) })}</Banner> : null}
        <Problem kind={send.problem} />
        <CourierClaim claim={order.courier_claim} />
        {order.blocked ? <Banner tone="info">{t(`refund.blocked.${order.blocked}`)}</Banner> : <>
          <RefundFields order={order} pick={pick} reason={reason} disabled={send.busy} onPick={(p) => { setPick(p); setSent(null); }} onReason={setReason} />
          <RefundAmount priced={priced} />
          {overLimit ? <Banner tone="warning">{t("refund.owner")}</Banner> : null}
        </>}
        {order.refunds.length > 0 ? <section className="flex flex-col gap-3 border-t border-line pt-5"><h3 className="text-[15px] font-medium text-ink">{t("refund.history")}</h3><RefundHistory refunds={order.refunds} timeZone={timeZone} /></section> : null}
        {order.can_cancel ? <div className="border-t border-line pt-5"><Button variant="danger" disabled={send.busy} onClick={() => { send.clear(); setCanceling(true); }}>{t("refund.cancel.open")}</Button></div> : null}
      </div>
    </Sheet>
  );
}

function CancelOrder({ code, order, send, onBack, onClose, onDone }: {
  readonly code: string; readonly order: OrderRefunds; readonly send: ReturnType<typeof useMerchantRefund>; readonly onBack: () => void; readonly onClose: () => void; readonly onDone: () => void;
}) {
  const t = useT();
  const amount = formatCents(order.left_cents, useLocale());
  const [reason, setReason] = useState<CannotReason | null>(null);
  return (
    <Sheet busy={send.busy} open tone="danger" onOpenChange={(o) => !o && onClose()} title={t("refund.cancel.title", { code })} description={t("refund.cancel.body", { amount })} closeLabel={t("common.actions.close")}
      footer={<>
        <Button variant="ghost" disabled={send.busy} onClick={onBack}>{t("refund.cancel.back")}</Button>
        <Button variant="danger" size="lg" busy={send.busy} disabled={!reason} onClick={() => { if (reason) void send.cannotFulfil(order.version, reason).then((r) => { if (r !== null) onDone(); }); }}>
          {t("refund.cancel.confirm", { amount })}
        </Button>
      </>}>
      <div className="flex flex-col gap-5">
        <Problem kind={send.problem} />
        <ChoiceChips label={t("refund.reasonLabel")} layout="list" choices={CANNOT.map((r) => ({ value: r, label: t(`refund.cancel.reason.${r}`) }))} value={reason} onChange={setReason} />
      </div>
    </Sheet>
  );
}
