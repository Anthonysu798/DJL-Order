// /cart (07 UX-005): what is in the order, how it gets to you, the full price, and the way to checkout.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AlertIcon, Blank, Button, buttonVariants, Notice, PickupIcon, Skeleton } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { useOnline } from "../connectivity/index.ts";
import { BillPart, DetailsPart, LeadPart, PAGE_TITLE, PLAIN_WIDTH, SplitSheet } from "../plain-page/index.ts";
import { CartLines } from "./CartLines.tsx";
import { Cutlery, KitchenNote, ModePicker } from "./CartOptions.tsx";
import { PriceSummary } from "./PriceSummary.tsx";
import { isFinal } from "./cartErrors.ts";
import { useCart, type CartState } from "./useCart.ts";

type Cart = ReturnType<typeof useCart>;

function ReadyCart({ flow, state }: { readonly flow: Cart; readonly state: Extract<CartState, { kind: "ready" }> }) {
  const t = useT();
  const locale = useLocale();
  const { cart, saved } = state;
  const { quote, mode, problem, busy } = flow;
  const locked = cart.status === "LOCKED";
  const blocked = locked || cart.lines.some((l) => !l.available);
  const text = problem ? t(problem.key, problem.minCents !== null ? { amount: formatCents(problem.minCents, locale) } : {}) : null;
  const edit = (op: Parameters<Cart["edit"]>[0]) => void flow.edit(op);
  return (
    <SplitSheet>
      <LeadPart>
        <h1 className={PAGE_TITLE}>{t("shop.cart.title")}</h1>
        <p className="mt-1 text-base text-ink-muted">{t("shop.cart.from", { store: cart.store.name })}</p>
        {locked ? <Notice tone="warning" className="mt-6" action={<Button size="sm" shape="key" className="min-h-11" onClick={flow.startOver}>{t("shop.cart.startNew")}</Button>}>{t("shop.cart.inCheckout")}</Notice> : null}
        <div className="mt-6"><CartLines lines={cart.lines} busy={busy !== null || locked} onEdit={edit} /></div>
        {locked ? null : <Link href={`/s/${cart.store.slug}`} className={`${buttonVariants({ variant: "secondary", shape: "key" })} mt-5 w-fit`}>{t("shop.cart.addMore")}</Link>}
      </LeadPart>
      {locked ? null : (
        <DetailsPart>
          <div className="flex flex-col gap-6 md:max-w-[480px]"><ModePicker modes={saved.modes} value={mode ?? "PICKUP"} busy={busy !== null} onEdit={edit} /><Cutlery on={cart.cutlery} busy={busy !== null} onChange={(on) => void flow.setCutlery(on)} /><KitchenNote cart={cart} busy={busy !== null} onEdit={edit} /></div>
        </DetailsPart>
      )}
      <BillPart>
        <PriceSummary cart={cart} quote={quote} pricing={!blocked && !problem}>
          <div className="mt-4 flex flex-col gap-3">
            {flow.repriced && quote ? <Notice tone="warning">{t("shop.cart.repriced")}</Notice> : null}
            {text ? <Notice tone="danger" role="alert" action={quote || isFinal(problem) ? undefined : <Button size="sm" shape="key" className="min-h-11" onClick={() => void flow.reload()}>{t("common.actions.retry")}</Button>}>{text}</Notice> : null}
            <Button variant="primary" size="lg" shape="key" className="m-tnum w-full whitespace-normal" disabled={!quote || blocked || busy === "edit"} busy={busy === "checkout"} onClick={() => void flow.checkout()}>
              {quote ? t("shop.cart.checkoutTotal", { total: formatCents(quote.total_cents, locale) }) : t("shop.cart.checkout")}
            </Button>
            <p className="text-sm text-ink-subtle">{t("shop.cart.nothingYet")}</p>
          </div>
        </PriceSummary>
      </BillPart>
    </SplitSheet>
  );
}

function LoadingCart() {
  const t = useT();
  return (
    <div aria-busy>
      <p role="status" className="sr-only">{t("shop.cart.loading")}</p>
      <SplitSheet>
        <LeadPart><h1 className={PAGE_TITLE}>{t("shop.cart.title")}</h1><Skeleton className="mt-6 h-28" /><Skeleton className="mt-4 h-28" /></LeadPart>
        <BillPart><Skeleton className="h-48" /></BillPart>
      </SplitSheet>
    </div>
  );
}

export function CartPage() {
  const t = useT();
  const online = useOnline();
  const flow = useCart();
  const { state } = flow;
  let body: ReactNode;
  if (state.kind === "loading") body = <LoadingCart />;
  else if (state.kind === "empty") body = <Blank page icon={PickupIcon} title={<h1>{t("shop.cart.emptyTitle")}</h1>} body={t("shop.cart.emptyBody")} action={<Link href="/search" className={buttonVariants({ variant: "primary", size: "lg", shape: "key" })}>{t("shop.cart.browse")}</Link>} />;
  else if (state.kind === "error") body = <Blank page icon={AlertIcon} title={<h1>{t("shop.cart.errorTitle")}</h1>} body={t("shop.cart.errorBody")} action={<Button shape="key" size="lg" onClick={() => void flow.reload()}>{t("common.actions.retry")}</Button>} />;
  else body = <ReadyCart flow={flow} state={state} />;
  return (
    <main id="main" className={`${PLAIN_WIDTH} flex-1`}>
      {!online ? <Notice tone="offline" className="mt-6">{t("shop.errors.offline")}</Notice> : null}
      {body}
    </main>
  );
}
