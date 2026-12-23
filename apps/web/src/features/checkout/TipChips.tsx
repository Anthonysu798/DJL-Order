// Courier tip for delivery (03 §5.2 step 4): None / 10 / 15 / 18 / 20 %, default None; the server re-quotes.
"use client";
import { useT } from "@maple/i18n";
import { cx, Panel } from "@maple/ui";
import type { TipPercent } from "./usePayFlow.ts";

const OPTIONS: readonly TipPercent[] = [0, 10, 15, 18, 20];

export function TipChips({ selected, disabled, onChoose }: { readonly selected: TipPercent | null; readonly disabled: boolean; readonly onChoose: (p: TipPercent) => void }) {
  const t = useT();
  return (
    <Panel title={t("checkout.tip.title")} description={t("checkout.tip.note")}>
      <div role="group" aria-label={t("checkout.tip.title")} className="flex flex-wrap gap-2">
        {OPTIONS.map((p) => {
          const on = selected === p;
          return (
            <button key={p} type="button" aria-pressed={on} disabled={disabled} onClick={() => { if (!on) onChoose(p); }}
              className={cx("m-tnum min-h-11 min-w-16 rounded-sm border px-4 text-[15px] font-medium transition-colors duration-150 disabled:opacity-50",
                on ? "border-accent bg-accent text-on-accent" : "border-line-strong text-ink hover:border-ink-subtle")}>
              {p === 0 ? t("checkout.tip.none") : t("checkout.tip.percent", { percent: p })}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
