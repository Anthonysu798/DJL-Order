// Settings → Delivery (08 §7): how far, who drives, and the restaurant's own fee and time. Saved apart from the profile form.
"use client";
import type { DeliverySettings, StoreView } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { Banner, Button, Panel, Skeleton } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { DeliveryTermsFields, formFromTerms, termsFromForm, type DeliveryTermsForm } from "../delivery-terms/index.ts";
import { useStore } from "../merchant-shell/index.ts";

interface Loaded { readonly saved: DeliverySettings; readonly form: DeliveryTermsForm }
type Notice = { readonly tone: "info" | "danger"; readonly text: string } | null;
const same = (a: DeliveryTermsForm, b: DeliveryTermsForm) => a.mode === b.mode && a.km === b.km && a.fee === b.fee && a.eta === b.eta;

export function DeliveryPanel() {
  const t = useT();
  const locale = useLocale();
  const { view, apply } = useStore();
  const path = `/v1/merchant/stores/${view.id}/delivery` as const;
  const [state, setState] = useState<Loaded | "loading" | "error">("loading");
  const [notice, setNotice] = useState<Notice>(null);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const show = useCallback((saved: DeliverySettings) => setState({ saved, form: formFromTerms(saved.delivery, locale) }), [locale]);
  const load = useCallback(async () => {
    try { show(await apiCall<DeliverySettings>("GET", path)); } catch { setState("error"); }
  }, [path, show]);
  useEffect(() => {
    let current = true; // an answer that arrives after a newer request must not overwrite what is being typed
    apiCall<DeliverySettings>("GET", path).then((saved) => { if (current) show(saved); }, () => { if (current) setState("error"); });
    return () => { current = false; };
  }, [path, show]);

  if (state === "loading") return <Panel title={t("settings.delivery.title")}><Skeleton className="h-28 w-full" /></Panel>;
  if (state === "error") {
    return (
      <Panel title={t("settings.delivery.title")}>
        <Banner tone="danger" action={<Button size="sm" onClick={() => { setState("loading"); void load(); }}>{t("common.actions.retry")}</Button>}>{t("settings.delivery.loadFailed")}</Banner>
      </Panel>
    );
  }
  const { saved, form } = state;
  const usesCouriers = form.mode === "MAPLE_COURIERS" || form.mode === "BOTH";
  const dirty = !same(form, formFromTerms(saved.delivery, locale));

  const failed = async (e: unknown) => {
    const code = e instanceof ApiFailure ? e.code : "INTERNAL";
    if (code === "REVISION_CONFLICT") {
      apply(await apiCall<StoreView>("GET", `/v1/merchant/stores/${view.id}`));
      await load();
    }
    const key = code === "REVISION_CONFLICT" ? "settings.errors.conflict" : code === "VALIDATION_FAILED" ? "settings.delivery.needOne" : "shell.errors.actionFailed";
    setNotice({ tone: "danger", text: t(key) });
  };
  const save = async () => {
    const delivery = termsFromForm(form);
    setFeeError(delivery === null ? t("menu.errors.invalidPrice") : null);
    if (delivery === null) return;
    setSaving(true);
    setNotice(null);
    try {
      const next = await apiCall<DeliverySettings>("PUT", path, { expected_version: view.version, delivery });
      apply({ ...view, version: next.version, accepts_delivery: next.delivery.mode !== "OFF" });
      show(next);
      setNotice({ tone: "info", text: t("settings.delivery.saved") });
    } catch (e) {
      await failed(e).catch(() => setNotice({ tone: "danger", text: t("shell.errors.actionFailed") }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title={t("settings.delivery.title")} description={t("settings.delivery.body")}>
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <DeliveryTermsFields value={form} set={(patch) => setState({ saved, form: { ...form, ...patch } })} feeError={feeError} disabled={saving} />
        {usesCouriers ? <p className="text-sm text-ink-muted">{t(saved.couriers_available ? "onboarding.fulfillment.feesNote" : "onboarding.notice.MAPLE_COURIERS_OFF")}</p> : null}
        <Button type="submit" busy={saving} disabled={!dirty} className="self-start">{t("settings.delivery.save")}</Button>
      </form>
    </Panel>
  );
}
