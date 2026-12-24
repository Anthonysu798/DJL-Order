// The pay area: server notices (focused, so screen readers and keyboards land on them), the price-hold countdown
// (CHK-004), and the one primary action — "Pay $16.93" or, once the hold ends, "Refresh price".
"use client";
import { formatElapsed, useT } from "@maple/i18n";
import { Button, ClockIcon, cx, Icon, Notice as NoticeBox, Section } from "@maple/ui";
import { useEffect, useRef, type ReactNode } from "react";
import { useNow } from "../clock/index.ts";
import { PART } from "../plain-page/index.ts";
import { HOLD_ANNOUNCE_MS, holdRemainingMs, holdState } from "./checkoutModel.ts";
import { TermsNote } from "./SellerSection.tsx";
import type { Notice } from "./useActionRunner.ts";

export function NoticeArea({ notice }: { readonly notice: Notice | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (notice && notice.tone !== "info") ref.current?.focus(); }, [notice]);
  return (
    <div ref={ref} tabIndex={-1} className={cx("outline-none", notice && "pb-8")}>
      {notice ? <NoticeBox tone={notice.tone} role={notice.tone === "info" ? "status" : "alert"}>{notice.text}</NoticeBox> : null}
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

interface Props {
  /** "Pay $16.93": the only button on the page that names an amount. */
  readonly payLabel: string;
  /** The total once more, for the phone layout; right above whatever pays. */
  readonly total: ReactNode;
  readonly storeName: string;
  readonly expiresAt: string;
  readonly quoteExpired: boolean;
  readonly needsContact: boolean;
  /** Delivery without an address: the quote is PROVISIONAL and never payable (06 §5.7). */
  readonly needsAddress: boolean;
  /** Hidden while Stripe's own form (with its own Pay button) is on screen. */
  readonly showPay: boolean;
  readonly busy: "pay" | "refresh" | null;
  readonly locked: boolean;
  readonly onPay: () => void;
  readonly onRefresh: () => void;
  readonly children?: ReactNode;
}

function HoldTime({ remaining }: { readonly remaining: number }) {
  const t = useT();
  return (
    <p className={cx("m-tnum flex min-h-11 items-center gap-1.5 text-sm", remaining <= HOLD_ANNOUNCE_MS ? "text-warning" : "text-ink-muted")}>
      <Icon icon={ClockIcon} size={16} />{t("checkout.expiry.held", { time: formatElapsed(remaining) })}
    </p>
  );
}

export function PaySection({ payLabel, total, storeName, expiresAt, quoteExpired, needsContact, needsAddress, showPay, busy, locked, onPay, onRefresh, children }: Props) {
  const t = useT();
  const hold = useHold(expiresAt, quoteExpired);
  const ended = hold.state === "ended";
  const blocker = needsAddress ? t("checkout.pay.needAddress") : needsContact ? t("checkout.pay.needContact") : null;
  return (
    <Section className={PART} title={t("checkout.card.title")} actions={hold.state === "visible" ? <HoldTime remaining={hold.remaining} /> : undefined}>
      <p className="sr-only" role="status">
        {hold.announce === "ended" ? t("checkout.expiry.ended") : hold.announce === "soon" ? t("checkout.expiry.held", { time: formatElapsed(HOLD_ANNOUNCE_MS) }) : ""}
      </p>
      <div className="flex flex-col gap-3">
        {ended ? (
          <>
            <p className="text-[15px] text-ink">{t("checkout.expiry.ended")}</p>
            <Button variant="primary" size="lg" shape="key" className="w-full" busy={busy === "refresh"} disabled={locked} onClick={onRefresh}>{t("checkout.expiry.refresh")}</Button>
          </>
        ) : children ?? (showPay ? (
          <>
            {total}
            <Button variant="primary" size="lg" shape="key" className="w-full" busy={busy === "pay"} disabled={locked || blocker !== null} onClick={onPay}
              aria-describedby={blocker ? "pay-blocker" : undefined}>{payLabel}</Button>
            {blocker ? <p id="pay-blocker" className="text-sm text-ink">{blocker}</p> : null}
          </>
        ) : null)}
        <TermsNote />
        <p className="max-w-[60ch] text-sm text-ink-subtle">{t("checkout.pay.holdNote", { store: storeName })}</p>
      </div>
    </Section>
  );
}
