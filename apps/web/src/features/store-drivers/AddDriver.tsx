// Add a driver in two steps: name + mobile, then the code the driver reads out from their phone (05 §5).
"use client";
import type { DriverCodeSent, StoreDriver } from "@maple/contracts";
import { LOCALE_NAMES, LOCALES, isLocale, useLocale, useT, type Locale } from "@maple/i18n";
import { Button, Field, Sheet } from "@maple/ui";
import { useState, type FormEvent } from "react";
import { toE164 } from "../phone-number/index.ts";
import { driverErrorKey } from "./driverErrors.ts";
import { driversApi } from "./driversApi.ts";

export interface DriverSheetProps { readonly storeId: string; readonly onClose: () => void; readonly onChanged: () => void }

export function AddDriver({ storeId, onClose, onChanged, onConfirmed }: DriverSheetProps & { readonly onConfirmed: (d: StoreDriver) => void }) {
  const t = useT();
  const [sent, setSent] = useState<DriverCodeSent | null>(null);
  const [busy, setBusy] = useState(false);
  if (sent) return <DriverCode storeId={storeId} sent={sent} onSent={setSent} onClose={onClose} onConfirmed={onConfirmed} />;
  return (
    <Sheet busy={busy} open onOpenChange={(o) => !o && onClose()} title={t("driver.list.add")} closeLabel={t("common.actions.close")}>
      <DriverForm storeId={storeId} busy={busy} setBusy={setBusy} onSent={(s) => { setSent(s); onChanged(); }} />
    </Sheet>
  );
}

function DriverForm({ storeId, busy, setBusy, onSent }: { readonly storeId: string; readonly busy: boolean; readonly setBusy: (busy: boolean) => void; readonly onSent: (s: DriverCodeSent) => void }) {
  const t = useT();
  const mine = useLocale();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [locale, setLocale] = useState<Locale>(mine);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const number = toE164(phone);
    if (!number) return setError(t("driver.list.errors.phone"));
    setBusy(true);
    setError(null);
    try { onSent(await driversApi.add(storeId, { name: name.trim(), phone_e164: number, locale })); } catch (err) { setError(t(driverErrorKey(err), { name: name.trim() })); setBusy(false); }
  }
  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => void submit(e)} noValidate>
      <Field label={t("driver.list.name")} hint={t("driver.list.nameHint")} maxLength={40} autoComplete="off" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      <Field label={t("driver.list.number")} hint={t("driver.list.numberHint")} error={error} type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">{t("driver.list.language")}
        <select value={locale} onChange={(e) => { if (isLocale(e.target.value)) setLocale(e.target.value); }}
          className="min-h-12 rounded-sm border border-field bg-surface px-3 text-[15px] font-normal text-ink hover:border-line-strong">
          {LOCALES.map((l) => <option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>)}
        </select>
      </label>
      <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!name.trim() || !phone.trim()}>{t("driver.list.send")}</Button>
    </form>
  );
}

export function DriverCode({ storeId, sent, onSent, onClose, onConfirmed }: {
  readonly storeId: string; readonly sent: DriverCodeSent; readonly onSent: (s: DriverCodeSent) => void; readonly onClose: () => void; readonly onConfirmed: (d: StoreDriver) => void;
}) {
  const t = useT();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { name, driver_id: id } = sent.driver;
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) { setError(t(driverErrorKey(e), { name })); } finally { setBusy(false); }
  };
  return (
    <Sheet busy={busy} open onOpenChange={(o) => !o && onClose()} title={t("driver.list.codeTitle", { name })} description={t("driver.list.codeHint", { name })} closeLabel={t("common.actions.close")}
      footer={<Button variant="ghost" disabled={busy} onClick={onClose}>{t("driver.list.later")}</Button>}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) void run(async () => onConfirmed(await driversApi.confirm(storeId, id, sent.challenge_id, code))); }}>
        <Field label={t("auth.code.label")} hint={t("driver.list.phone", { last4: sent.driver.phone_last4 })} error={error} inputMode="numeric" autoComplete="off" maxLength={6} autoFocus
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputClassName="m-tnum min-h-14 text-center text-2xl tracking-[0.4em]" />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="lg" busy={busy} disabled={code.length !== 6}>{t("driver.list.check")}</Button>
          <Button disabled={busy} size="lg" onClick={() => void run(async () => { onSent(await driversApi.resend(storeId, id)); setCode(""); })}>{t("driver.list.resend")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
