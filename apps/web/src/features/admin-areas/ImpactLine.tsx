// "This changes what customers see for 12 restaurants": read out when it changes.
"use client";
import { useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import type { Impact } from "./useAreaImpact.ts";

export function ImpactLine({ impact, onRetry }: { readonly impact: Impact; readonly onRetry: () => void }) {
  const t = useT();
  const words = impact === "loading" ? t("areas.impactLoading") : impact === "failed" ? t("areas.impactFailed")
    : impact.stores === 0 ? t("areas.impactNone") : t("areas.impact", { stores: impact.stores, carts: impact.open_carts });
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p role="status" className="m-tnum min-w-0 flex-1 basis-56 text-[15px] font-medium text-ink">{words}</p>
      {impact === "failed" ? <Button size="sm" onClick={onRetry}>{t("common.actions.retry")}</Button> : null}
    </div>
  );
}
