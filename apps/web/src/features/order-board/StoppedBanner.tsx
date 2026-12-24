// Shown to everyone on the board while the store is stopped for food safety (EC-243). When the answer about "since when"
// doesn't arrive, it says only what is known, that the store is stopped, and asks again.
"use client";
import type { StoreStop } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner } from "@maple/ui";
import { useEffect, useRef, useState } from "react";
import { apiData } from "../api/index.ts";
import { useStore } from "../merchant-shell/index.ts";

const ASK_AGAIN_MS = 15_000;
export const stopPath = (storeId: string) => `/v1/merchant/stores/${storeId}/stop` as const;

/** `started`: the stop this person just made here. The button they pressed is gone, so the banner takes the focus. */
export function StoppedBanner({ started }: { readonly started: StoreStop | null }) {
  const t = useT();
  const locale = useLocale();
  const { view } = useStore();
  const suspended = view.status === "SUSPENDED";
  const [read, setRead] = useState<StoreStop | "failed" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!suspended) return;
    let current = true;
    let timer = 0;
    const ask = () => apiData<StoreStop>("GET", stopPath(view.id)).then((s) => { if (current) setRead(s); }, () => {
      if (!current) return;
      setRead((old) => (old === null ? "failed" : old));
      timer = window.setTimeout(() => void ask(), ASK_AGAIN_MS);
    });
    void ask();
    return () => { current = false; window.clearTimeout(timer); setRead(null); }; // the next stop starts without this one's time
  }, [suspended, view.id]);
  const shown = read ?? (suspended ? started : null);
  useEffect(() => {
    if (!started || !suspended) return;
    const id = window.setTimeout(() => box.current?.focus(), 0); // after the sheet has let go of the focus
    return () => window.clearTimeout(id);
  }, [started, suspended]);
  if (!suspended || !shown || (shown !== "failed" && !shown.stopped)) return null; // suspended for another reason: not this banner's story
  return (
    <div ref={box} tabIndex={-1} className="rounded-md">
      <Banner tone="danger">{shown === "failed" ? t("safety.stop.stoppedUnknown", { store: view.name }) : !shown.since ? t("safety.stop.stoppedNoTime", { store: view.name })
        : t("safety.stop.stopped", { store: view.name, time: formatScheduled(shown.since, locale, view.timezone) })}</Banner>
    </div>
  );
}
