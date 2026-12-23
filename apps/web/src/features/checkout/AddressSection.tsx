// Delivery address (03 §5.2 step 3, 05 §3.2, EC-127/130). The only place a street address is typed: never in chat.
// Visible labels, browser autofill, errors linked to fields and the first invalid field focused (UX-006-5).
"use client";
import type { CheckoutAddressBody, CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AddressFields, draftFrom, useAddressForm, useSavedAddresses } from "../address-form/index.ts";

interface Props {
  readonly review: CheckoutReview;
  readonly locked: boolean;
  readonly busy: boolean;
  readonly onSave: (body: CheckoutAddressBody, done: () => void) => void;
}

export function AddressSection({ review, locked, busy, onSave }: Props) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const d = review.delivery;
  if (!d) return null;
  if (!d.needs_address && d.summary && !editing) {
    return (
      <Panel title={t("checkout.address.title")}
        actions={locked ? undefined : <Button variant="ghost" flush="end" onClick={() => setEditing(true)}>{t("checkout.address.change")}</Button>}>
        <p className="text-[15px] break-words text-ink">{d.summary}</p>
        {d.eta_min_range ? <p className="m-tnum mt-1 text-sm text-ink-muted">{t("checkout.address.eta", { min: d.eta_min_range[0], max: d.eta_min_range[1] })}</p> : null}
        {d.leave_at_door ? <p className="mt-1 text-sm text-ink-muted">{t("checkout.address.leaveAtDoor")}</p> : null}
        {locked ? <p className="mt-2 text-sm text-ink-subtle">{t("checkout.address.changeLocked")}</p> : null}
      </Panel>
    );
  }
  // Changing a confirmed address: until the new one is priced, the order (and Pay) still use the current one.
  const current = !d.needs_address && d.summary ? d.summary : null;
  return <AddressForm locked={locked} busy={busy} current={current} onCancel={() => setEditing(false)} onSave={(b) => onSave(b, () => setEditing(false))} />;
}

interface FormProps {
  readonly locked: boolean;
  readonly busy: boolean;
  readonly current: string | null;
  readonly onCancel: () => void;
  readonly onSave: (b: CheckoutAddressBody) => void;
}

function AddressForm({ locked, busy, current, onCancel, onSave }: FormProps) {
  const t = useT();
  const form = useAddressForm();
  const { draft, set } = form;
  const saved = useSavedAddresses();
  // Their default goes in by itself, unless they already started typing. Nothing is sent until they save it.
  const offered = useRef(false);
  useEffect(() => {
    const first = saved.find((a) => a.is_default);
    if (!first || offered.current) return;
    offered.current = true;
    if (!draft.line1 && !draft.city && !draft.postal) set(draftFrom(first));
  }, [saved, draft, set]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = form.check();
    if (body) onSave(body);
  };

  return (
    <Panel title={t("checkout.address.title")} description={t("checkout.address.lead")}>
      <form ref={form.formRef} method="post" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {saved.length > 0 ? (
          <fieldset disabled={locked}>
            <legend className="text-sm font-medium text-ink">{t("checkout.address.saved")}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {saved.map((a) => (
                <Button key={a.address_id} type="button" variant="secondary" aria-pressed={draft.line1 === a.line1 && draft.postal === a.postal_code}
                  className="aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg" onClick={() => set({ ...draftFrom(a), leaveAtDoor: draft.leaveAtDoor })}>
                  {a.label ?? a.line1}
                </Button>
              ))}
            </div>
          </fieldset>
        ) : null}
        <AddressFields form={form} disabled={locked} />
        <label className="flex min-h-11 items-center gap-3 py-2 text-[15px] text-ink">
          <input type="checkbox" name="leaveAtDoor" checked={draft.leaveAtDoor} disabled={locked} onChange={(e) => set({ leaveAtDoor: e.target.checked })}
            className="size-4 shrink-0 accent-[var(--m-accent)]" />
          <span>{t("checkout.address.leaveAtDoor")}</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="secondary" busy={busy} disabled={locked}>{t("checkout.address.save")}</Button>
          {current ? <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>{t("checkout.address.keep")}</Button> : null}
        </div>
        {current ? <p className="text-sm text-ink-subtle">{t("checkout.address.stillUsing", { address: current })}</p> : null}
      </form>
    </Panel>
  );
}
