// Non-review states of the checkout page: loading skeleton, link/expiry problems, confirming the order.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, Clock01Icon, Icon, InformationCircleIcon, SquareLock02Icon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useSavedCart } from "../cart-memory/index.ts";
import { Block } from "./CheckoutControls.tsx";
import type { LoadProblem } from "./checkoutErrors.ts";
import { shortOrderRef, type PollPhase } from "./checkoutModel.ts";

const LINES = [0, 1, 2] as const;

/** Grey shapes where the steps and the receipt will stand, with the kit's shimmer. No headings: the page has none yet. */
export function CheckoutSkeleton() {
  const t = useT();
  return (
    <div className="co-wrap" aria-busy>
      <h1 className="cx-sr">{t("checkout.title")}</h1>
      <p role="status" className="cx-sr">{t("checkout.loading")}</p>
      <div className="co" aria-hidden="true">
        <div className="co-l">
          <span className="sk co-sk-title" />
          <div className="blk first"><span className="sk co-sk-h" /><span className="sk co-sk-tile" /></div>
          <div className="blk"><span className="sk co-sk-h" /><span className="sk co-sk-f" /><span className="sk co-sk-f" /><span className="sk co-sk-btn" /></div>
          <div className="blk"><span className="sk co-sk-h" /><span className="sk co-sk-tile" /></div>
        </div>
        <div className="co-r">
          <div className="co-sk-row"><span className="sk c co-sk-logo" /><span className="sk t co-sk-name" /></div>
          {LINES.map((i) => <div key={i} className="co-sk-bill"><span className="sk t co-sk-w1" /><span className="sk t co-sk-w2" /></div>)}
          <span className="sk co-sk-pay-b" />
        </div>
      </div>
    </div>
  );
}

/** A page with one thing to say: what happened, then the one next step. */
function PlainMessage({ icon, title, body, action }: { readonly icon: IconGlyph; readonly title: string; readonly body: string; readonly action?: ReactNode }) {
  return (
    <>
      <div className="co-state-b"><Icon icon={icon} className="i" /></div>
      <h1>{title}</h1>
      <p>{body}</p>
      {action}
    </>
  );
}

const NEXT_STEP = "btn k lg press";
const ICONS: Partial<Record<LoadProblem, IconGlyph>> = { "link-used": SquareLock02Icon, "link-invalid": SquareLock02Icon, expired: Clock01Icon, "not-taken": InformationCircleIcon, closed: Clock01Icon };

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
    <div ref={ref} tabIndex={-1} role="alert" className="co-state">
      <PlainMessage icon={ICONS[problem] ?? AlertCircleIcon} title={copy.title} body={copy.body}
        action={retry ? <button type="button" className={NEXT_STEP} onClick={onRetry}>{t("common.actions.retry")}</button>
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
    <div role="status" className="co-state">
      <PlainMessage icon={InformationCircleIcon} title={t("checkout.summary.editOrder")} body={t("checkout.summary.editDone")} />
    </div>
  );
}

/** Polling for the order: calm words only, no looping motion; never a failure (03 §5.2 step 6). */
export function ConfirmingPanel({ phase, sure, checkoutId }: { readonly phase: PollPhase; readonly sure: boolean; readonly checkoutId: string }) {
  const t = useT();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const text = phase === "support" ? t("checkout.confirming.support", { code: shortOrderRef(checkoutId) })
    : !sure ? t("checkout.confirming.checking")
    : t(phase === "slow" ? "checkout.confirming.slow" : "checkout.confirming.sending");
  return (
    <Block ref={ref} title={t(sure ? "checkout.confirming.title" : "checkout.confirming.checkingTitle")}>
      <div className="tile"><Icon icon={Clock01Icon} className="i" /><p role="status">{text}</p></div>
    </Block>
  );
}
