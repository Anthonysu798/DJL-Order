// Non-review states of the checkout page: loading skeleton, link/expiry problems, confirming the order.
"use client";
import { useT } from "@maple/i18n";
import { Button, buttonVariants, Section, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useSavedCart } from "../cart-memory/index.ts";
import type { LoadProblem } from "./checkoutErrors.ts";
import { BillPart, DetailsPart, LeadPart, PAGE_TITLE, PART, SplitSheet } from "../plain-page/index.ts";
import { shortOrderRef, type PollPhase } from "./checkoutModel.ts";

/** Grey blocks where the order will stand; still, because the wait is short. */
export function CheckoutSkeleton() {
  const t = useT();
  return (
    <div aria-busy>
      <h1 className="sr-only">{t("checkout.title")}</h1>
      <p role="status" className="sr-only">{t("checkout.loading")}</p>
      <SplitSheet>
        <LeadPart><Skeleton className="h-8 w-2/3" /><Skeleton className="mt-3 h-5 w-1/3" /></LeadPart>
        <BillPart>
          <Skeleton className="h-6 w-28" />
          <Skeleton className="mt-5 h-5" />
          <Skeleton className="mt-3 h-5 w-4/5" />
          <Skeleton className="mt-8 h-5" />
          <Skeleton className="mt-3 h-5" />
          <Skeleton className="mt-4 h-14" />
        </BillPart>
        <DetailsPart>
          <div className={PART}><Skeleton className="h-6 w-32" /><Skeleton className="mt-5 h-12" /><Skeleton className="mt-4 h-12" /><Skeleton className="mt-4 h-12 w-60" /></div>
          <div className={PART}><Skeleton className="h-6 w-28" /><Skeleton className="mt-5 h-12" /></div>
        </DetailsPart>
      </SplitSheet>
    </div>
  );
}

/** A page with one thing to say: what happened, then the one next step. */
function PlainMessage({ title, body, action }: { readonly title: string; readonly body: string; readonly action?: ReactNode }) {
  return (
    <>
      <h1 className={PAGE_TITLE}>{title}</h1>
      <p className="mt-3 max-w-[56ch] text-[15px] text-ink-muted">{body}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </>
  );
}

const NEXT_STEP = buttonVariants({ variant: "primary", size: "lg", shape: "key" });

export function ProblemState({ problem, checkoutId, onRetry }: { readonly problem: LoadProblem; readonly checkoutId: string; readonly onRetry: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, [problem]);
  const copy = problem === "link-used" ? { title: t("checkout.link.usedTitle"), body: t("checkout.link.usedBody") }
    : problem === "link-invalid" ? { title: t("checkout.link.invalidTitle"), body: t("checkout.link.invalidBody") }
    : problem === "expired" ? { title: t("checkout.link.expiredTitle"), body: t("checkout.link.expiredBody") }
    : problem === "not-taken" ? { title: t("checkout.link.notTakenTitle"), body: t("checkout.link.notTakenBody") }
    : problem === "closed" ? { title: t("checkout.link.closedTitle"), body: t("checkout.link.closedBody") }
    : { title: t("common.states.errorTitle"), body: problem === "offline" ? t("checkout.offline") : t("checkout.loadError") };
  const cart = useSavedCart();
  const retry = problem === "offline" || problem === "error";
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="py-12 outline-none">
      <PlainMessage title={copy.title} body={copy.body}
        action={retry ? <Button variant="primary" size="lg" shape="key" onClick={onRetry}>{t("common.actions.retry")}</Button>
          : problem === "link-used" ? <Link href={`/account/checkout/${checkoutId}`} className={NEXT_STEP}>{t("checkout.link.signIn")}</Link>
          : problem === "not-taken" ? <Link href="/search" className={NEXT_STEP}>{t("shop.cart.browse")}</Link>
          : cart && cart.count > 0 ? <Link href="/cart" className={NEXT_STEP}>{t("shop.bar.view")}</Link> : undefined} />
    </div>
  );
}

/** The cart is open again. An order started on this site goes back to its cart; one from a chat is edited in the chat. */
export function EditedState({ toCart }: { readonly toCart: boolean }) {
  const t = useT();
  const router = useRouter();
  useEffect(() => { if (toCart) router.replace("/cart"); }, [toCart, router]);
  if (toCart) return <CheckoutSkeleton />;
  return (
    <div role="status" className="py-12">
      <PlainMessage title={t("checkout.summary.editOrder")} body={t("checkout.summary.editDone")} />
    </div>
  );
}

/** Polling for the order: calm words only, no looping motion; never a failure (03 §5.2 step 6). */
export function ConfirmingPanel({ phase, sure, checkoutId }: { readonly phase: PollPhase; readonly sure: boolean; readonly checkoutId: string }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const text = phase === "support" ? t("checkout.confirming.support", { code: shortOrderRef(checkoutId) })
    : !sure ? t("checkout.confirming.checking")
    : t(phase === "slow" ? "checkout.confirming.slow" : "checkout.confirming.sending");
  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      <Section className={PART} title={t(sure ? "checkout.confirming.title" : "checkout.confirming.checkingTitle")}>
        <p role="status" className="max-w-[60ch] text-[15px] text-ink">{text}</p>
      </Section>
    </div>
  );
}
