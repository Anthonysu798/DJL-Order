// /m/settings (08 §7): store profile + ordering, saved as one PATCH carrying the store version.
"use client";
import type { StoreView } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Banner, Button, PageBody, Panel, toast } from "@maple/ui";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { AlertPhonesPanel } from "../alert-phones/index.ts";
import { DevicesPanel } from "../store-devices/index.ts";
import { CouriersPanel } from "../store-couriers/index.ts";
import { DriversPanel } from "../store-drivers/index.ts";
import { PosPanel } from "../store-pos/index.ts";
import { PermitsPanel } from "../store-permits/index.ts";
import { PasskeysPanel } from "../passkeys/index.ts";
import { DeliveryPanel } from "./DeliveryPanel.tsx";
import { EditablePanels, ReadOnlyPanel } from "./SettingsPanels.tsx";
import { buildPatch, formFromView, type SettingsForm } from "./settingsForm.ts";

export function StoreSettings() {
  const t = useT();
  const { view, role, apply } = useStore();
  const locale = useLocale();
  const [form, setForm] = useState<SettingsForm>(() => formFromView(view, locale));
  const [saving, setSaving] = useState(false);
  const [errorField, setErrorField] = useState<"min_order" | "phone" | null>(null);
  const canEdit = role !== "STAFF";
  const disabled = !canEdit || saving;
  const result = buildPatch(view, form);
  const dirty = !result.ok || result.changed > 0;
  const set = <K extends keyof SettingsForm>(k: K, v: SettingsForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    if (!result.ok) return setErrorField(result.field);
    setErrorField(null);
    setSaving(true);
    try {
      const next = await apiCall<StoreView>("PATCH", `/v1/merchant/stores/${view.id}/settings`, result.patch);
      apply(next);
      setForm(formFromView(next, locale));
      toast({ tone: "success", title: t("settings.saved") });
    } catch (e) {
      const code = e instanceof ApiFailure ? e.code : "INTERNAL";
      if (code === "REVISION_CONFLICT") setForm(formFromView(view, locale));
      toast({ tone: "danger", title: code === "REVISION_CONFLICT" ? t("settings.errors.conflict") : code === "UNSAFE_TEXT" ? t("settings.errors.unsafe")
        : code === "VALIDATION_FAILED" ? t("settings.errors.invalid") : t("shell.errors.actionFailed") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <MerchantHeader title={t("settings.title")} />
      <PageBody>
        {!canEdit ? <Banner tone="info">{t("shell.errors.roleNotAllowed")}</Banner> : null}
        <form className="grid gap-10 xl:gap-16 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] xl:items-start" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="flex flex-col gap-8">
            <EditablePanels form={form} set={set} disabled={disabled} errorField={errorField} isOwner={role === "OWNER"} />
          </div>
          <div className="flex flex-col gap-6 xl:sticky xl:top-20">
            <ReadOnlyPanel />
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2" role="status" aria-live="polite">
                {dirty ? <span className="mr-auto text-sm text-ink-subtle">{t("settings.unsaved")}</span> : null}
                {dirty ? <Button variant="ghost" size="sm" disabled={saving} onClick={() => setForm(formFromView(view, locale))}>{t("settings.discard")}</Button> : null}
                <Button type="submit" variant="primary" busy={saving} disabled={!dirty}>{t("settings.save")}</Button>
              </div>
            ) : null}
          </div>
        </form>
        {canEdit ? <div id="licence" className="scroll-mt-24"><Panel title={t("safety.permit.title")} description={t("safety.permit.body")}><PermitsPanel key={`${view.id}-${view.version}`} storeId={view.id} isOwner={role === "OWNER"} /></Panel></div> : null}
        {canEdit ? <div id="square" className="scroll-mt-24"><PosPanel key={view.id} storeId={view.id} timeZone={view.timezone} isOwner={role === "OWNER"} /></div> : null}
        {canEdit ? <DeliveryPanel /> : null}
        {canEdit ? <CouriersPanel key={`couriers-${view.id}`} storeId={view.id} isOwner={role === "OWNER"} /> : null}
        {canEdit ? <AlertPhonesPanel storeId={view.id} /> : null}
        {canEdit ? <DevicesPanel storeId={view.id} storeName={view.name} timeZone={view.timezone} /> : null}
        {canEdit ? <DriversPanel storeId={view.id} /> : null}
        <PasskeysPanel timeZone={view.timezone} />
      </PageBody>
    </>
  );
}
