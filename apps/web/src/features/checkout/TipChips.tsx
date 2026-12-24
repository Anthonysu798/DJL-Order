// Courier tip for delivery (03 §5.2 step 4): None / 10 / 15 / 18 / 20 %, default None; the server re-quotes.
"use client";
import { useT } from "@maple/i18n";
import { ChoiceSegments, Section } from "@maple/ui";
import { useEffect, useRef } from "react";
import { PART } from "../plain-page/index.ts";
import type { TipPercent } from "./usePayFlow.ts";

const OPTIONS: readonly TipPercent[] = [0, 10, 15, 18, 20];

export function TipChips({ selected, disabled, onChoose }: { readonly selected: TipPercent | null; readonly disabled: boolean; readonly onChoose: (p: TipPercent) => void }) {
  const t = useT();
  const strip = useRef<HTMLDivElement>(null);
  const chose = useRef(false);
  // The strip is locked while the server re-prices, and a locked control loses the keyboard's place. Give it back.
  useEffect(() => {
    if (disabled || !chose.current) return;
    chose.current = false;
    if (document.activeElement === document.body) strip.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
  }, [disabled]);
  const choose = (value: string) => {
    const percent = OPTIONS.find((p) => String(p) === value);
    if (percent === undefined) return;
    chose.current = true;
    onChoose(percent);
  };
  return (
    <Section className={PART} title={t("checkout.tip.title")} description={t("checkout.tip.note")}>
      <div ref={strip}>
        <ChoiceSegments label={t("checkout.tip.title")} value={selected === null ? null : String(selected)} disabled={disabled} onChange={choose}
          rows={OPTIONS.map((p) => ({ value: String(p), label: p === 0 ? t("checkout.tip.none") : t("checkout.tip.percent", { percent: p }) }))} />
      </div>
    </Section>
  );
}
