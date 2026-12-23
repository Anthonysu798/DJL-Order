// The pay area: server notices (focused, so screen readers and keyboards land on them), the price-hold countdown
// (CHK-004), and the one primary action — "Pay $16.93" or, once the hold ends, "Refresh price".
"use client";
import { formatCents, formatElapsed, useLocale, useT } from "@maple/i18n";
import { Banner, Button, ClockIcon, StatusChip } from "@maple/ui";
import { useEffect, useRef, type ReactNode } from "react";
import { useNow } from "../clock/index.ts";
import { HOLD_ANNOUNCE_MS, holdRemainingMs, holdState } from "./checkoutModel.ts";
import type { Notice } from "./useActionRunner.ts";

export function NoticeArea({ notice }: { readonly notice: Notice | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (notice && notice.tone !== "info") ref.current?.focus(); }, [notice]);
  return (
    <div ref={ref} tabIndex={-1} className="outline-none" role={notice && notice.tone !== "info" ? "alert" : undefined}>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
    </div>
  );
}

/** Ticks once a second; announces only at 2:00 and at 0 (aria-live stays off for the ticking pill). */
export function useHold(expiresAt: string, forcedEnded: boolean) {
  const now = useNow(0);
  const remaining = now === 0 ? Number.POSITIVE_INFINITY : holdRemainingMs(expiresAt, now);
  const state = forcedEnded ? "ended" : now === 0 ? "hidden" : holdState(remaining);
  const announce = state === "ended" ? "ended" : remaining <= HOLD_ANNOUNCE_MS ? "soon" : "none";
  return { state, remaining, announce } as const;
}

interface Props {
  readonly totalCents: number;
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

export function PaySection({ totalCents, storeName, expiresAt, quoteExpired, needsContact, needsAddress, showPay, busy, locked, onPay, onRefresh, children }: Props) {
  const t = useT();
  const locale = useLocale();
  const hold = useHold(expiresAt, quoteExpired);
  const ended = hold.state === "ended";
  const label = t("checkout.pay.action", { total: formatCents(totalCents, locale) });
  const blocker = needsAddress ? t("checkout.pay.needAddress") : needsContact ? t("checkout.pay.needContact") : null;
  return (
    <section aria-label={label} className="flex flex-col gap-3">
      {hold.state === "visible" ? (
        <div className="flex justify-end">
          <StatusChip tone={hold.remaining <= HOLD_ANNOUNCE_MS ? "warning" : "neutral"} icon={ClockIcon} className="m-tnum">
            {t("checkout.expiry.held", { time: formatElapsed(hold.remaining) })}
          </StatusChip>
        </div>
      ) : null}
      <p className="sr-only" role="status">
        {hold.announce === "ended" ? t("checkout.expiry.ended") : hold.announce === "soon" ? t("checkout.expiry.held", { time: formatElapsed(HOLD_ANNOUNCE_MS) }) : ""}
      </p>
      {ended ? (
        <>
          <p className="text-[15px] text-ink">{t("checkout.expiry.ended")}</p>
          <Button variant="primary" size="lg" className="w-full" busy={busy === "refresh"} disabled={locked} onClick={onRefresh}>{t("checkout.expiry.refresh")}</Button>
        </>
      ) : children ?? (showPay ? (
        <>
          <Button variant="primary" size="lg" className="w-full" busy={busy === "pay"} disabled={locked || blocker !== null} onClick={onPay}
            aria-describedby={blocker ? "pay-blocker" : undefined}>{label}</Button>
          {blocker ? <p id="pay-blocker" className="text-sm text-ink-muted">{blocker}</p> : null}
        </>
      ) : null)}
      <p className="text-sm text-ink-subtle">{t("checkout.pay.holdNote", { store: storeName })}</p>
    </section>
  );
}
