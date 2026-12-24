// Delivery address (03 §5.2 step 3, 05 §3.2, EC-127/130). The only place a street address is typed: never in chat.
// Visible labels, browser autofill, errors linked to fields and the first invalid field focused (UX-006-5).
"use client";
import type { AccountAddress, CheckoutAddressBody, CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, CheckRow, RadioRows, Section } from "@maple/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AddressFields, draftFrom, useAddressForm, useSavedAddresses, type AddressDraft } from "../address-form/index.ts";
import { PART } from "../plain-page/index.ts";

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
      <Section className={PART} title={t("checkout.address.title")}
        actions={locked ? undefined : <Button variant="ghost" shape="key" flush="end" onClick={() => setEditing(true)}>{t("checkout.address.change")}</Button>}>
        <p className="text-[15px] break-words text-ink">{d.summary}</p>
        {d.eta_min_range ? <p className="m-tnum mt-1 text-sm text-ink-muted">{t("checkout.address.eta", { min: d.eta_min_range[0], max: d.eta_min_range[1] })}</p> : null}
        {d.leave_at_door ? <p className="mt-1 text-sm text-ink-muted">{t("checkout.address.leaveAtDoor")}</p> : null}
        {locked ? <p className="mt-2 text-sm text-ink-subtle">{t("checkout.address.changeLocked")}</p> : null}
      </Section>
    );
  }
  // Changing a confirmed address: until the new one is priced, the order (and Pay) still use the current one.
  const current = !d.needs_address && d.summary ? d.summary : null;
  return <AddressForm locked={locked} busy={busy} current={current} onCancel={() => setEditing(false)} onSave={(b) => onSave(b, () => setEditing(false))} />;
}

/** A saved address is chosen for as long as the fields still say the same. */
const sameAs = (d: AddressDraft, a: AccountAddress): boolean => {
  const s = draftFrom(a);
  return d.line1 === s.line1 && d.line2 === s.line2 && d.city === s.city && d.postal === s.postal;
};
/** Under the address's own name, where it is; without a name the street is the title and only the town is left to say. */
const savedRow = (a: AccountAddress) => ({
  value: a.address_id, label: a.label ?? a.line1, note: (a.label ? [a.line1, a.line2, a.city] : [a.line2, a.city]).filter(Boolean).join(", "),
});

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
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = saved.find((a) => a.address_id === picked && sameAs(draft, a));
  const pick = (id: string) => {
    const a = saved.find((x) => x.address_id === id);
    if (!a) return;
    setPicked(id);
    set({ ...draftFrom(a), leaveAtDoor: draft.leaveAtDoor });
  };
  // Their default goes in by itself, unless they already started typing. Nothing is sent until they save it.
  const offered = useRef(false);
  useEffect(() => {
    const first = saved.find((a) => a.is_default);
    if (!first || offered.current) return;
    offered.current = true;
    if (draft.line1 || draft.city || draft.postal) return;
    setPicked(first.address_id);
    set(draftFrom(first));
  }, [saved, draft, set]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = form.check();
    if (body) onSave(body);
  };

  return (
    <Section className={PART} title={t("checkout.address.title")} description={t("checkout.address.lead")}>
      <form ref={form.formRef} method="post" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {saved.length > 0 ? <RadioRows label={t("checkout.address.saved")} rows={saved.map(savedRow)} value={chosen?.address_id ?? null} disabled={locked} onChange={pick} /> : null}
        <AddressFields form={form} disabled={locked} />
        <CheckRow name="leaveAtDoor" label={t("checkout.address.leaveAtDoor")} checked={draft.leaveAtDoor} disabled={locked} onChange={(leaveAtDoor) => set({ leaveAtDoor })} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="secondary" shape="key" busy={busy} disabled={locked}>{t("checkout.address.save")}</Button>
          {current ? <Button type="button" variant="ghost" shape="key" disabled={busy} onClick={onCancel}>{t("checkout.address.keep")}</Button> : null}
        </div>
        {current ? <p className="text-sm text-ink-subtle">{t("checkout.address.stillUsing", { address: current })}</p> : null}
      </form>
    </Section>
  );
}
