// One screen (07 UX-006), laid out as the approved Checkout board: the steps on the left (how you want it, your details,
// tip for a delivery, who you buy from, payment), the receipt on the right with the one button that pays. On a phone the
// order folds under the title, the bill follows the steps and the button stays at the bottom of the screen.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { useRouter } from "next/navigation";
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import { forgetOrderedCart } from "../cart-memory/index.ts";
import { useHydrated } from "../page-start/index.ts";
import { KitSwitch } from "../shop-kit/index.ts";
import { AddressSection } from "./AddressSection.tsx";
import { rememberOrder } from "./channelMemory.ts";
import { orderHref } from "./orderLink.ts";
import { CheckoutLead } from "./CheckoutChrome.tsx";
import { Block } from "./CheckoutControls.tsx";
import type { LoadProblem } from "./checkoutErrors.ts";
import type { ActionKeys } from "./checkoutModel.ts";
import { ConfirmingPanel, EditedState } from "./CheckoutStates.tsx";
import { ContactSection } from "./ContactSection.tsx";
import { HowBlock } from "./HowBlock.tsx";
import { MockPayment } from "./MockPayment.tsx";
import { PhoneOrder, PhoneTotal, Receipt } from "./OrderSummary.tsx";
import { HoldProvider, NoticeArea, PayAction, PayBar, PayBlock, type PayActionProps, type PayMode } from "./PaySection.tsx";
import { SellerSection, TermsNote } from "./SellerSection.tsx";
import { TipChips } from "./TipChips.tsx";
import { useOrderPoll } from "./useOrderPoll.ts";
import { usePayFlow } from "./usePayFlow.ts";

const StripePayment = lazy(() => import("./StripePayment.tsx").then((m) => ({ default: m.StripePayment })));

interface Props {
  readonly review: CheckoutReview;
  readonly keys: ActionKeys;
  readonly resume: "authorized" | "uncertain" | null;
  readonly setReview: (r: CheckoutReview) => void;
  readonly onProblem: (p: LoadProblem) => void;
}

/** Asked for, never assumed (S7): a switch in the "Your details" step, applied at once. */
function CutleryRow({ checked, disabled, onChange }: { readonly checked: boolean; readonly disabled: boolean; readonly onChange: (on: boolean) => void }) {
  const t = useT();
  const id = useId();
  return (
    <div className="swr">
      <div className="tx"><b id={id}>{t("checkout.cutlery.label")}</b><p className="m" id={`${id}-hint`}>{t("checkout.cutlery.hint")}</p></div>
      <KitSwitch checked={checked} disabled={disabled} labelledBy={id} aria-describedby={`${id}-hint`} onChange={onChange} />
    </div>
  );
}

export function CheckoutReady({ review, keys, resume, setReview, onProblem }: Props) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const flow = usePayFlow({ review, keys, resume, setReview, onProblem });
  const goToOrder = useCallback((r: CheckoutReview & { order_id: string }) => {
    rememberOrder(r.order_id, r);
    forgetOrderedCart(r.checkout_id);
    router.replace(orderHref(r.order_id, r.tracking_token));
  }, [router]);
  const polling = flow.stage.kind !== "confirming" ? "off" : flow.stage.sure ? "authorized" : "uncertain";
  const phase = useOrderPoll(review.checkout_id, polling, { onOrder: goToOrder, onPaid: flow.authorized, onUnpaid: flow.unpaid });
  // Stripe's form draws its confirm button where the Pay button was: on the receipt and in the phone's bar.
  const [receiptSlot, setReceiptSlot] = useState<HTMLElement | null>(null);
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  // The payment form opens in its step, which may be off screen when Pay is pressed: go there.
  const payStep = useRef<HTMLElement>(null);
  const stageKind = flow.stage.kind;
  useEffect(() => { if (stageKind === "card") payStep.current?.focus(); }, [stageKind]);

  if (flow.stage.kind === "edited") return <EditedState toCart={review.channel === "WEB"} />;
  const stage = flow.stage;
  const inReview = stage.kind === "review";
  const locked = !inReview || flow.busy !== null;
  const payLabel = t("checkout.pay.action", { total: formatCents(stage.kind === "card" ? stage.pay.total_cents : review.quote.total_cents, locale) });
  const mode: PayMode = flow.notSelling || stage.kind === "confirming" ? "off" : stage.kind !== "card" ? "pay" : stage.pay.provider === "mock" ? "own" : "form";
  const action: PayActionProps = {
    mode, payLabel, needsContact: review.needs_contact, needsAddress: review.quote.quote_kind === "PROVISIONAL",
    busy: flow.busy === "pay" || flow.busy === "refresh" ? flow.busy : null, locked: flow.busy !== null,
    onPay: () => void flow.pay(), onRefresh: () => void flow.refresh(),
  };
  const edit = { canEdit: inReview, editing: flow.busy === "abandon", onEdit: () => void flow.editOrder() };
  // Drawn by the server, but nothing in it can be used before React runs (features/page-start).
  const waiting = !hydrated;

  return (
    <HoldProvider expiresAt={review.quote.expires_at} quoteExpired={flow.quoteExpired}>
      <div className="co-wrap">
        <div className="co">
          <div className="co-l">
            <CheckoutLead review={review} />
            <div inert={waiting}>
              <PhoneOrder review={review} {...edit} />
              <HowBlock review={review}>
                <AddressSection review={review} locked={locked} busy={flow.busy === "address"} onSave={(b, done) => void flow.saveAddress(b, done)} />
              </HowBlock>
              <Block title={t("checkout.contact.title")}>
                <ContactSection review={review} locked={locked} busy={flow.busy === "contact"} onSave={(b, done) => void flow.saveContact(b, done)} />
                <CutleryRow checked={review.cutlery} disabled={flow.busy !== null || stage.kind === "confirming"} onChange={(on) => void flow.setCutlery(on)} />
              </Block>
              {review.quote.fulfillment === "DELIVERY" ? <TipChips selected={flow.tip} disabled={locked} onChoose={(p) => void flow.chooseTip(p)} /> : null}
              <SellerSection seller={review.seller} />
              {flow.notSelling ? null : stage.kind === "confirming" ? <ConfirmingPanel phase={phase} sure={stage.sure} checkoutId={review.checkout_id} /> : (
                <PayBlock storeName={review.store.name} blockRef={payStep}>
                  {stage.kind === "card" ? (
                    stage.pay.provider === "mock"
                      ? <MockPayment pay={stage.pay} keys={keys} total={<PhoneTotal review={review} />} onAuthorized={flow.authorized} onDeclined={flow.declined} />
                      : (
                        <Suspense fallback={<span className="sk co-sk-pay" />}>
                          <StripePayment pay={stage.pay} payLabel={payLabel} slots={[receiptSlot, barSlot]} onAuthorized={flow.authorized} onDeclined={flow.declined} onUncertain={flow.uncertain} />
                        </Suspense>
                      )
                  ) : undefined}
                </PayBlock>
              )}
            </div>
          </div>
          <Receipt review={review} inert={waiting} {...edit}
            action={<><NoticeArea notice={flow.notice} /><PayAction {...action} slotRef={setReceiptSlot} /></>}
            fine={<div className="fine"><p className="dk">{t("pay.payment.cap")}</p><TermsNote /></div>} />
        </div>
        <PayBar {...action} notice={flow.notice} inert={waiting} slotRef={setBarSlot} />
      </div>
    </HoldProvider>
  );
}
