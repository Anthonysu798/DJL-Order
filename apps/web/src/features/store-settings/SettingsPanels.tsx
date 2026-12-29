// Settings form sections. Pure presentation: StoreSettings owns state and saving.
"use client";
import { useT } from "@maple/i18n";
import { Field, Panel, StoreStatusPill } from "@maple/ui";
import { useStore } from "../merchant-shell/index.ts";
import { CuisinePicker } from "./CuisinePicker.tsx";
import type { SettingsForm } from "./settingsForm.ts";

const ACCEPT_STEPS = [60, 120, 180, 240, 300, 420, 600] as const;
const selectCls = "min-h-12 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong disabled:opacity-60";

interface EditableProps {
  readonly form: SettingsForm;
  readonly set: <K extends keyof SettingsForm>(k: K, v: SettingsForm[K]) => void;
  readonly disabled: boolean;
  readonly errorField: "min_order" | "phone" | null;
  readonly isOwner: boolean;
}

export function EditablePanels({ form, set, disabled, errorField, isOwner }: EditableProps) {
  const t = useT();
  return (
    <>
      <Panel title={t("settings.profile.title")} description={t("settings.profile.hint")}>
        <div className="flex flex-col gap-5">
          <Field label={t("settings.profile.name")} required minLength={2} maxLength={80} value={form.name} disabled={disabled} onChange={(e) => set("name", e.target.value)} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="store-description" className="text-sm font-medium text-ink">{t("settings.profile.description")}</label>
            <textarea id="store-description" rows={3} maxLength={300} value={form.description} disabled={disabled} aria-describedby="store-description-hint"
              onChange={(e) => set("description", e.target.value)}
              className="rounded-sm border border-field bg-surface px-3 py-2 text-[15px] text-ink hover:border-line-strong disabled:opacity-60" />
            <p id="store-description-hint" className="flex justify-between gap-3 text-sm text-ink-subtle"><span>{t("settings.profile.descriptionHint")}</span><span className="m-tnum">{form.description.length}/300</span></p>
          </div>
          <Field label={t("settings.profile.pickup")} hint={t("settings.profile.pickupHint")} maxLength={200} value={form.pickup_instructions} disabled={disabled}
            onChange={(e) => set("pickup_instructions", e.target.value)} />
          <Field label={t("settings.profile.phone")} hint={t(isOwner ? "settings.profile.phoneHint" : "settings.profile.phoneOwner")} type="tel" autoComplete="off" value={form.phone}
            disabled={disabled || !isOwner} error={errorField === "phone" ? t("driver.list.errors.phone") : null} inputClassName="m-tnum" onChange={(e) => set("phone", e.target.value)} />
          <CuisinePicker value={form.cuisine_tags} disabled={disabled} onChange={(v) => set("cuisine_tags", v)} />
        </div>
      </Panel>
      <Panel title={t("settings.ordering.title")} description={t("settings.ordering.hint")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("settings.ordering.prepLabel")} type="number" min={3} max={120} value={form.prep_time_minutes} disabled={disabled}
            inputClassName="m-tnum" onChange={(e) => set("prep_time_minutes", Math.min(120, Math.max(3, Number.parseInt(e.target.value || "3", 10))))} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="accept-timeout" className="text-sm font-medium text-ink">{t("settings.ordering.accept")}</label>
            <select id="accept-timeout" className={`${selectCls} m-tnum`} value={form.accept_timeout_seconds} disabled={disabled} aria-describedby="accept-hint"
              onChange={(e) => set("accept_timeout_seconds", Number.parseInt(e.target.value, 10))}>
              {ACCEPT_STEPS.map((s) => <option key={s} value={s}>{s} {t("settings.ordering.acceptUnit")}</option>)}
            </select>
            <p id="accept-hint" className="text-sm text-ink-subtle">{t("settings.ordering.acceptHint")}</p>
          </div>
          <Field label={t("settings.ordering.minOrder")} hint={t("settings.ordering.minOrderHint")} inputMode="decimal" value={form.min_order} disabled={disabled}
            error={errorField === "min_order" ? t("menu.errors.invalidPrice") : null} inputClassName="m-tnum" onChange={(e) => set("min_order", e.target.value)} />
          <label className="flex min-h-11 items-center gap-3 self-center text-[15px] text-ink">
            <input type="checkbox" checked={form.accepts_pickup} disabled={disabled} className="size-4 accent-[var(--m-accent)]" onChange={(e) => set("accepts_pickup", e.target.checked)} />
            {t("settings.ordering.pickupOn")}
          </label>
          <label className="flex min-h-11 items-start gap-3 text-[15px] text-ink sm:col-span-2">
            <input type="checkbox" checked={form.voice_escalation_enabled} disabled={disabled} className="mt-1 size-4 accent-[var(--m-accent)]" onChange={(e) => set("voice_escalation_enabled", e.target.checked)} />
            <span className="flex flex-col">{t("settings.ordering.callOn")}<span className="text-sm text-ink-subtle">{t("settings.ordering.callHint")}</span></span>
          </label>
        </div>
      </Panel>
    </>
  );
}

export function ReadOnlyPanel() {
  const t = useT();
  const { view, status } = useStore();
  return (
    <Panel title={t("settings.readOnly.title")}>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-[15px]">
        <dt className="text-ink-subtle">{t("settings.readOnly.status")}</dt>
        <dd><StoreStatusPill status={status} /></dd>
        <dt className="text-ink-subtle">{t("settings.readOnly.location")}</dt><dd className="text-ink">{view.city}, {view.province}</dd>
        <dt className="text-ink-subtle">{t("settings.readOnly.timezone")}</dt><dd className="text-ink">{view.timezone}</dd>
        <dt className="text-ink-subtle">{t("settings.readOnly.source")}</dt>
        <dd className="text-ink">{view.order_source === "POS" ? t("settings.readOnly.sourcePos") : t("settings.readOnly.sourceDirect")}</dd>
      </dl>
    </Panel>
  );
}
