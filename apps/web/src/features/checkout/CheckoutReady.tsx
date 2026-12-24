// One screen (07 UX-006): store, the bill, contact, address and tip (delivery), then pay. From 1024px the bill stands beside
// the rest.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Skeleton, SwitchRow } from "@maple/ui";
import { useRouter } from "next/navigation";
import { lazy, Suspense, useCallback } from "react";
import { forgetOrderedCart } from "../cart-memory/index.ts";
import { useHydrated } from "../page-start/index.ts";
import { AddressSection } from "./AddressSection.tsx";
import { rememberOrder } from "./channelMemory.ts";
import { orderHref } from "./orderLink.ts";
import { StoreHeader } from "./CheckoutChrome.tsx";
import { BillPart, DetailsPart, LeadPart, PART, SplitSheet } from "../plain-page/index.ts";
import type { LoadProblem } from "./checkoutErrors.ts";
import type { ActionKeys } from "./checkoutModel.ts";
import { ConfirmingPanel, EditedState } from "./CheckoutStates.tsx";
import { ContactSection } from "./ContactSection.tsx";
import { MockPayment } from "./MockPayment.tsx";
import { OrderSummary, TotalLine } from "./OrderSummary.tsx";
import { NoticeArea, PaySection } from "./PaySection.tsx";
import { SellerSection } from "./SellerSection.tsx";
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

  if (flow.stage.kind === "edited") return <EditedState toCart={review.channel === "WEB"} />;
  const stage = flow.stage;
  const inReview = stage.kind === "review";
  const locked = !inReview || flow.busy !== null;
  const payLabel = t("checkout.pay.action", { total: formatCents(stage.kind === "card" ? stage.pay.total_cents : review.quote.total_cents, locale) });

  const total = <TotalLine review={review} />;

  return (
    <SplitSheet>
      <LeadPart><StoreHeader review={review} /></LeadPart>
      {/* Drawn by the server, but nothing in it can be used before React runs (features/page-start). */}
      <div className="contents" inert={!hydrated}>
        <BillPart><OrderSummary review={review} canEdit={inReview} editing={flow.busy === "abandon"} onEdit={() => void flow.editOrder()} /></BillPart>
        <DetailsPart>
          <ContactSection review={review} locked={locked} busy={flow.busy === "contact"} onSave={(b, done) => void flow.saveContact(b, done)} />
          <AddressSection review={review} locked={locked} busy={flow.busy === "address"} onSave={(b, done) => void flow.saveAddress(b, done)} />
          {review.quote.fulfillment === "DELIVERY" ? <TipChips selected={flow.tip} disabled={locked} onChoose={(p) => void flow.chooseTip(p)} /> : null}
          <SwitchRow className={PART} label={t("checkout.cutlery.label")} hint={t("checkout.cutlery.hint")} checked={review.cutlery}
            disabled={flow.busy !== null || stage.kind === "confirming"} onChange={(on) => void flow.setCutlery(on)} />
          <SellerSection seller={review.seller} />
          <NoticeArea notice={flow.notice} />
          {flow.notSelling ? null : stage.kind === "confirming" ? <ConfirmingPanel phase={phase} sure={stage.sure} checkoutId={review.checkout_id} /> : (
            <PaySection payLabel={payLabel} total={total} storeName={review.store.name} expiresAt={review.quote.expires_at}
              quoteExpired={flow.quoteExpired} needsContact={review.needs_contact} needsAddress={review.quote.quote_kind === "PROVISIONAL"} showPay={inReview}
              busy={flow.busy === "pay" || flow.busy === "refresh" ? flow.busy : null} locked={flow.busy !== null}
              onPay={() => void flow.pay()} onRefresh={() => void flow.refresh()}>
              {stage.kind === "card" ? (
                stage.pay.provider === "mock"
                  ? <MockPayment pay={stage.pay} keys={keys} total={total} onAuthorized={flow.authorized} onDeclined={flow.declined} />
                  : (
                    <Suspense fallback={<Skeleton className="h-56" />}>
                      <StripePayment pay={stage.pay} payLabel={payLabel} total={total} onAuthorized={flow.authorized} onDeclined={flow.declined} onUncertain={flow.uncertain} />
                    </Suspense>
                  )
              ) : undefined}
            </PaySection>
          )}
        </DetailsPart>
      </div>
    </SplitSheet>
  );
}
