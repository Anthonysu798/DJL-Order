// Delivery choice, distance, and the restaurant's own fee and time (08 §3 step 7, §7). The caller owns the state and saving.
"use client";
import { DeliveryChoice } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { cx, Field } from "@maple/ui";
import { ownDrivers, type DeliveryTermsForm } from "./deliveryTermsForm.ts";

interface Props {
  readonly value: DeliveryTermsForm;
  readonly set: (patch: Partial<DeliveryTermsForm>) => void;
  readonly feeError: string | null;
  readonly disabled?: boolean;
}

const minutes = (v: string) => Math.min(120, Math.max(10, Number.parseInt(v || "10", 10)));

export function DeliveryTermsFields({ value: f, set, feeError, disabled = false }: Props) {
  const t = useT();
  return (
    <>
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium text-ink">{t("onboarding.fulfillment.delivery")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {DeliveryChoice.options.map((m) => (
            <label key={m} className={cx("flex min-h-12 cursor-pointer items-center gap-3 rounded-sm border px-3 text-[15px]", f.mode === m ? "border-accent bg-accent-wash text-ink" : "border-line text-ink-muted hover:border-line-strong")}>
              <input type="radio" name="delivery" checked={f.mode === m} onChange={() => set({ mode: m })} className="size-4 accent-[var(--m-accent)]" />{t(`onboarding.fulfillment.deliveryOption.${m}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {f.mode === "OFF" ? null : (
        <div className="flex flex-col gap-2">
          <label htmlFor="radius" className="flex justify-between text-sm font-medium text-ink">{t("onboarding.fulfillment.radius")}<span className="m-tnum text-ink-muted">{t("onboarding.fulfillment.radiusValue", { km: f.km })}</span></label>
          <input id="radius" type="range" min={1} max={10} step={1} value={f.km} disabled={disabled} onChange={(e) => set({ km: Number.parseInt(e.target.value, 10) })} className="h-11 accent-[var(--m-accent)]" />
        </div>
      )}
      {ownDrivers(f.mode) ? (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("onboarding.fulfillment.fee")} inputMode="decimal" value={f.fee} error={feeError} disabled={disabled} onChange={(e) => set({ fee: e.target.value })} inputClassName="m-tnum" />
          <Field label={t("onboarding.fulfillment.eta")} type="number" min={10} max={120} value={f.eta} disabled={disabled} onChange={(e) => set({ eta: minutes(e.target.value) })} inputClassName="m-tnum" />
        </div>
      ) : null}
    </>
  );
}
