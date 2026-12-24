// "This changes what customers see for 12 restaurants": read out when it changes.
"use client";
import { useT } from "@maple/i18n";
import type { Impact } from "./useAreaImpact.ts";

export function ImpactLine({ impact }: { readonly impact: Impact }) {
  const t = useT();
  const words = impact === "loading" ? t("areas.impactLoading") : impact === "failed" ? t("areas.impactFailed")
    : impact.stores === 0 ? t("areas.impactNone") : t("areas.impact", { stores: impact.stores, carts: impact.open_carts });
  return <p role="status" className="m-tnum text-[15px] font-medium text-ink">{words}</p>;
}
