// Non-review states of the checkout page: loading skeleton, link/expiry problems, confirming the order.
"use client";
import { useT } from "@maple/i18n";
import { AlertIcon, Button, buttonVariants, ClockIcon, EmptyState, Icon, Panel, Skeleton } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useSavedCart } from "../cart-memory/index.ts";
import type { LoadProblem } from "./checkoutErrors.ts";
import { shortOrderRef, type PollPhase } from "./checkoutModel.ts";

export function CheckoutSkeleton() {
  const t = useT();
  return (
    <div className="flex flex-col gap-6 pt-6" aria-busy>
      <p role="status" className="sr-only">{t("checkout.loading")}</p>
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-40 rounded-md" />
      <Skeleton className="h-48 rounded-md" />
      <Skeleton className="h-14" />
    </div>
  );
}

export function ProblemState({ problem, checkoutId, onRetry }: { readonly problem: LoadProblem; readonly checkoutId: string; readonly onRetry: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, [problem]);
  const copy = problem === "link-used" ? { title: t("checkout.link.usedTitle"), body: t("checkout.link.usedBody") }
    : problem === "link-invalid" ? { title: t("checkout.link.invalidTitle"), body: t("checkout.link.invalidBody") }
    : problem === "expired" ? { title: t("checkout.link.expiredTitle"), body: t("checkout.link.expiredBody") }
    : problem === "closed" ? { title: t("checkout.link.closedTitle"), body: t("checkout.link.closedBody") }
    : { title: t("common.states.errorTitle"), body: problem === "offline" ? t("checkout.offline") : t("checkout.loadError") };
  const cart = useSavedCart();
  const retry = problem === "offline" || problem === "error";
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="mt-4 outline-none">
      <EmptyState icon={problem === "expired" ? ClockIcon : AlertIcon} title={copy.title} body={copy.body}
        action={retry ? <Button variant="primary" onClick={onRetry}>{t("common.actions.retry")}</Button>
          : problem === "link-used" ? <Link href={`/account/checkout/${checkoutId}`} className={buttonVariants({ variant: "primary" })}>{t("checkout.link.signIn")}</Link>
          : cart && cart.count > 0 ? <Link href="/cart" className={buttonVariants({ variant: "primary" })}>{t("shop.bar.view")}</Link> : undefined} />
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
    <div role="status" className="mt-4">
      <EmptyState title={t("checkout.summary.editOrder")} body={t("checkout.summary.editDone")} />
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
      <Panel title={t(sure ? "checkout.confirming.title" : "checkout.confirming.checkingTitle")}>
        <p role="status" className="flex items-start gap-3 text-[15px] text-ink">
          <Icon icon={ClockIcon} size={18} className="mt-0.5 shrink-0 text-ink-subtle" />
          <span>{text}</span>
        </p>
      </Panel>
    </div>
  );
}
