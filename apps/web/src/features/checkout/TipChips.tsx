// Courier tip for delivery (03 §5.2 step 4): None / 10 / 15 / 18 / 20 %, default None; the server re-quotes. Five tiles in
// a row, as on the approved board. They carry no amounts: only the server works out money, and it says what a tip comes
// to in the bill once one is chosen.
"use client";
import { useT } from "@maple/i18n";
import { RadioGroup } from "radix-ui";
import { useEffect, useRef } from "react";
import { Block } from "./CheckoutControls.tsx";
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
    <Block title={t("checkout.tip.title")}>
      <div ref={strip}>
        <RadioGroup.Root className="tips" aria-label={t("checkout.tip.title")} orientation="horizontal" value={selected === null ? "" : String(selected)} disabled={disabled} onValueChange={choose}>
          {OPTIONS.map((p) => (
            <RadioGroup.Item key={p} value={String(p)} className="tip"><b>{p === 0 ? t("checkout.tip.none") : t("checkout.tip.percent", { percent: p })}</b></RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
      <p className="hint">{t("checkout.tip.note")}</p>
    </Block>
  );
}
