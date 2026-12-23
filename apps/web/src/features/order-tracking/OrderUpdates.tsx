// "Get updates on this device" on the order page (07 UX-007). Shown only where it can work: a browser that supports it
// (on an iPhone that means the installed app), our helper running, and updates on offer. The browser asks after the tap.
"use client";
import { useT } from "@maple/i18n";
import { BellIcon, Button, Icon } from "@maple/ui";
import { useEffect, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { addressOfThisBrowser, canNotify, NotificationsBlocked, rememberUpdates, signUpThisBrowser, updatesOn } from "./orderUpdates.ts";
import { trackingApi } from "./trackingApi.ts";

type Problem = "blocked" | "failed" | "ended";

/** The key to sign up with, once everything it needs is there. Stays null otherwise, and the card stays away. */
function useOffer(ended: boolean): string | null {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    if (ended || !canNotify()) return;
    let left = false;
    void navigator.serviceWorker.ready.then(() => trackingApi.pushOffer())
      .then((offer) => { if (!left) setKey(offer.public_key); }).catch(() => undefined);
    return () => { left = true; };
  }, [ended]);
  return ended ? null : key;
}

export function OrderUpdates({ orderId, token, ended }: { readonly orderId: string; readonly token: string | null; readonly ended: boolean }) {
  const t = useT();
  const key = useOffer(ended);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  useEffect(() => { if (ended) rememberUpdates(orderId, false); else setOn(updatesOn(orderId) && canNotify() && Notification.permission === "granted"); }, [orderId, ended]);
  if (!key) return null;

  const change = async (next: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      if (next) await trackingApi.follow(orderId, token, await signUpThisBrowser(key));
      else {
        const endpoint = await addressOfThisBrowser();
        if (endpoint) await trackingApi.unfollow(orderId, token, endpoint);
      }
      rememberUpdates(orderId, next);
      setOn(next);
    } catch (error) {
      setProblem(error instanceof NotificationsBlocked ? "blocked" : error instanceof ApiFailure && error.code === "INVALID_TRANSITION" ? "ended" : "failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="order-updates" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line pt-4">
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
        <Icon icon={BellIcon} className="mt-0.5 shrink-0 text-ink-muted" />
        <div className="min-w-0">
          <h2 id="order-updates" className="font-display text-lg leading-6 font-medium text-ink">{t("track.updates.title")}</h2>
          <p className="text-sm text-ink-muted" aria-live="polite">{t(on ? "track.updates.active" : "track.updates.body")}</p>
          {problem ? <p role="alert" className="mt-1 text-sm text-danger">{t(`track.updates.${problem}`)}</p> : null}
        </div>
      </div>
      <Button busy={busy} onClick={() => void change(!on)}>{t(on ? "track.updates.off" : "track.updates.on")}</Button>
    </section>
  );
}
