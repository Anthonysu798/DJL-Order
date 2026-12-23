// /cart (07 UX-005): what is in the order, how it gets to you, the full price, and the way to checkout.
"use client";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AlertIcon, Banner, Button, buttonVariants, EmptyState, Panel, PickupIcon, Skeleton } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { useOnline } from "../connectivity/index.ts";
import { CartLines } from "./CartLines.tsx";
import { KitchenNote, ModePicker } from "./CartOptions.tsx";
import { PriceSummary } from "./PriceSummary.tsx";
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
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_400px] md:gap-8">
      <div className="flex flex-col gap-6">
        {locked ? <Banner tone="warning" action={<Button size="sm" className="min-h-11" onClick={flow.startOver}>{t("shop.cart.startNew")}</Button>}>{t("shop.cart.inCheckout")}</Banner> : null}
        <Panel><CartLines lines={cart.lines} busy={busy !== null || locked} onEdit={edit} /></Panel>
        {locked ? null : <Link href={`/s/${cart.store.slug}`} className={`${buttonVariants({ variant: "secondary" })} w-fit`}>{t("shop.cart.addMore")}</Link>}
        {locked ? null : <Panel bodyClassName="flex flex-col gap-6"><ModePicker modes={saved.modes} value={mode ?? "PICKUP"} busy={busy !== null} onEdit={edit} /><KitchenNote cart={cart} busy={busy !== null} onEdit={edit} /></Panel>}
      </div>
      <div className="flex flex-col gap-3 md:sticky md:top-6">
        <PriceSummary cart={cart} quote={quote} pricing={!blocked && !problem}>
          <div className="mt-3 flex flex-col gap-3">
            {flow.repriced && quote ? <Banner tone="warning">{t("shop.cart.repriced")}</Banner> : null}
            {text ? <div role="alert"><Banner tone="danger" action={quote ? undefined : <Button size="sm" className="min-h-11" onClick={() => void flow.reload()}>{t("common.actions.retry")}</Button>}>{text}</Banner></div> : null}
            <Button variant="primary" size="lg" className="m-tnum w-full whitespace-normal" disabled={!quote || blocked || busy === "edit"} busy={busy === "checkout"} onClick={() => void flow.checkout()}>
              {quote ? t("shop.cart.checkoutTotal", { total: formatCents(quote.total_cents, locale) }) : t("shop.cart.checkout")}
            </Button>
            <p className="text-sm text-ink-subtle">{t("shop.cart.nothingYet")}</p>
          </div>
        </PriceSummary>
      </div>
    </div>
  );
}

export function CartPage() {
  const t = useT();
  const online = useOnline();
  const flow = useCart();
  const { state } = flow;
  let body: ReactNode;
  if (state.kind === "loading") body = <div aria-busy className="flex flex-col gap-4"><p role="status" className="sr-only">{t("shop.cart.loading")}</p><Skeleton className="h-40 rounded-lg" /><Skeleton className="h-48 rounded-lg" /></div>;
  else if (state.kind === "empty") body = <Panel><EmptyState icon={PickupIcon} title={t("shop.cart.emptyTitle")} body={t("shop.cart.emptyBody")} action={<Link href="/search" className={buttonVariants({ variant: "primary" })}>{t("shop.cart.browse")}</Link>} /></Panel>;
  else if (state.kind === "error") body = <Panel><EmptyState icon={AlertIcon} title={t("shop.cart.errorTitle")} body={t("shop.cart.errorBody")} action={<Button onClick={() => void flow.reload()}>{t("common.actions.retry")}</Button>} /></Panel>;
  else body = <ReadyCart flow={flow} state={state} />;
  return (
    <main id="main" className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-4 py-6 pb-16 sm:px-6 sm:py-12 lg:px-8">
      {!online ? <Banner tone="offline">{t("shop.errors.offline")}</Banner> : null}
      <div>
        <h1 className="font-display text-[40px] leading-[1.05] font-medium tracking-[-0.025em] text-ink sm:text-[60px]">{t("shop.cart.title")}</h1>
        {state.kind === "ready" ? <p className="mt-1 text-lg text-ink-subtle">{t("shop.cart.from", { store: state.cart.store.name })}</p> : null}
      </div>
      {body}
    </main>
  );
}
