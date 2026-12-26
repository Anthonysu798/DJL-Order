// The pay area, in the places the approved board gives it: the Payment step in the left column (the price-hold
// countdown, CHK-004, and whatever the stage shows there), and the one primary action — "Pay $16.93" or, once the hold
// ends, "Refresh price" — on the receipt and, on a phone, in the bar at the bottom. Server notices stand with that
// action and take the focus, so screen readers and keyboards land on them.
"use client";
import { formatElapsed, useT } from "@maple/i18n";
import { Clock01Icon, Icon, InformationCircleIcon } from "@maple/ui";
import { createContext, useContext, useEffect, useId, useRef, type ReactNode, type Ref } from "react";
import { useNow } from "../clock/index.ts";
import { Block, CoButton, CoNotice } from "./CheckoutControls.tsx";
import { HOLD_ANNOUNCE_MS, holdRemainingMs, holdState } from "./checkoutModel.ts";
import type { Notice } from "./useActionRunner.ts";

export function NoticeArea({ notice }: { readonly notice: Notice | null }) {
  const ref = useRef<HTMLDivElement>(null);
  // Drawn on the receipt and in the phone's bar; only the one on screen can take the focus.
  useEffect(() => { if (notice && notice.tone !== "info") ref.current?.focus(); }, [notice]);
  return (
    <div ref={ref} tabIndex={-1} className="co-note">
      {notice ? <CoNotice tone={notice.tone} role={notice.tone === "info" ? "status" : "alert"}>{notice.text}</CoNotice> : null}
    </div>
  );
}

/** Ticks once a second; announces only at 2:00 and at 0 (aria-live stays off for the ticking time). */
export function useHold(expiresAt: string, forcedEnded: boolean) {
  const now = useNow(0);
  const remaining = now === 0 ? Number.POSITIVE_INFINITY : holdRemainingMs(expiresAt, now);
  const state = forcedEnded ? "ended" : now === 0 ? "hidden" : holdState(remaining);
  const announce = state === "ended" ? "ended" : remaining <= HOLD_ANNOUNCE_MS ? "soon" : "none";
  return { state, remaining, announce } as const;
}

type Hold = ReturnType<typeof useHold>;
const HoldContext = createContext<Hold>({ state: "hidden", remaining: Number.POSITIVE_INFINITY, announce: "none" });

/** One clock for the step and for both copies of the button, so they agree on the second the hold ends. Only they are
 *  drawn again on each tick: what stands inside (Stripe's form) is left alone. */
export function HoldProvider({ expiresAt, quoteExpired, children }: { readonly expiresAt: string; readonly quoteExpired: boolean; readonly children: ReactNode }) {
  const hold = useHold(expiresAt, quoteExpired);
  return <HoldContext value={hold}>{children}</HoldContext>;
}

function HoldTime({ remaining }: { readonly remaining: number }) {
  const t = useT();
  return (
    <span className={remaining <= HOLD_ANNOUNCE_MS ? "held soon" : "held"}>
      <Icon icon={Clock01Icon} className="i s" />{t("checkout.expiry.held", { time: formatElapsed(remaining) })}
    </span>
  );
}

interface BlockProps {
  readonly storeName: string;
  /** Takes the focus when the payment form opens. */
  readonly blockRef: Ref<HTMLElement>;
  /** The payment form (Stripe's, or the test card). Without one, the step says what the Pay button will open. */
  readonly children?: ReactNode;
}

/** The Payment step. Once the hold ends, the form is taken away: nothing can be paid at an old price. */
export function PayBlock({ storeName, blockRef, children }: BlockProps) {
  const t = useT();
  const hold = useContext(HoldContext);
  const ended = hold.state === "ended";
  return (
    <Block ref={blockRef} title={t("checkout.card.title")} aside={hold.state === "visible" ? <HoldTime remaining={hold.remaining} /> : undefined}>
      <p className="cx-sr" role="status">
        {hold.announce === "ended" ? t("checkout.expiry.ended") : hold.announce === "soon" ? t("checkout.expiry.held", { time: formatElapsed(HOLD_ANNOUNCE_MS) }) : ""}
      </p>
      <div className="co-paybody">
        {ended ? <div className="tile"><Icon icon={Clock01Icon} className="i" /><p>{t("checkout.expiry.ended")}</p></div>
          : children ?? <p className="m">{t("pay.payment.next")}</p>}
        <div className="tile"><Icon icon={InformationCircleIcon} className="i" /><p className="m">{t("checkout.pay.holdNote", { store: storeName })}</p></div>
      </div>
    </Block>
  );
}

/** What stands where the button is while the price is held: our Pay button, the place Stripe's form puts its own, or
 *  nothing (the test card has its two buttons in the Payment step). `off`: nothing can be paid here now. */
export type PayMode = "pay" | "form" | "own" | "off";

export interface PayActionProps {
  readonly mode: PayMode;
  /** "Pay $16.93": the only button on the page that names an amount. */
  readonly payLabel: string;
  readonly needsContact: boolean;
  /** Delivery without an address: the quote is PROVISIONAL and never payable (06 §5.7). */
  readonly needsAddress: boolean;
  readonly busy: "pay" | "refresh" | null;
  readonly locked: boolean;
  readonly onPay: () => void;
  readonly onRefresh: () => void;
  /** Where Stripe's form draws its confirm button. */
  readonly slotRef?: (el: HTMLElement | null) => void;
}

/** Whether anything stands here now. */
const shows = (mode: PayMode, ended: boolean): boolean => mode === "pay" || mode === "form" || (ended && mode !== "off");

export function PayAction({ mode, payLabel, needsContact, needsAddress, busy, locked, onPay, onRefresh, slotRef }: PayActionProps) {
  const t = useT();
  const hold = useContext(HoldContext);
  const blockerId = useId();
  if (mode === "off") return null;
  if (hold.state === "ended") {
    return <CoButton className="lg paybtn" busy={busy === "refresh"} disabled={locked} onClick={onRefresh}>{t("checkout.expiry.refresh")}</CoButton>;
  }
  if (mode === "form") return <div className="co-slot" ref={slotRef} />;
  if (mode !== "pay") return null;
  const blocker = needsAddress ? t("checkout.pay.needAddress") : needsContact ? t("checkout.pay.needContact") : null;
  return (
    <>
      <CoButton className="lg paybtn" busy={busy === "pay"} disabled={locked || blocker !== null} onClick={onPay} aria-describedby={blocker ? blockerId : undefined}>{payLabel}</CoButton>
      {blocker ? <p id={blockerId} className="co-need">{blocker}</p> : null}
    </>
  );
}

/** Phone only: the notices and the button, kept at the bottom of the screen. Gone while it would be empty. */
export function PayBar({ notice, inert, ...action }: PayActionProps & { readonly notice: Notice | null; readonly inert: boolean }) {
  const t = useT();
  const hold = useContext(HoldContext);
  const ended = hold.state === "ended";
  if (!notice && !shows(action.mode, ended)) return null;
  return (
    <div className="paybar" inert={inert}>
      <NoticeArea notice={notice} />
      <PayAction {...action} />
      {!ended && (action.mode === "pay" || action.mode === "form") ? <p className="cap">{t("pay.payment.cap")}</p> : null}
    </div>
  );
}
