// Delivery address (03 §5.2 step 3, 05 §3.2, EC-127/130). The only place a street address is typed: never in chat.
// Labels inside the fields, browser autofill, errors linked to fields and the first invalid field focused (UX-006-5).
// Drawn inside the "How you want it" step: a grey tile once the address is confirmed, the form until then.
"use client";
import type { AccountAddress, CheckoutAddressBody, CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Icon, Location01Icon } from "@maple/ui";
import { RadioGroup } from "radix-ui";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AddressFields, draftFrom, useAddressForm, useSavedAddresses, type AddressDraft } from "../address-form/index.ts";
import { KitSwitch } from "../shop-kit/index.ts";
import { CoButton } from "./CheckoutControls.tsx";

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
      <>
        <div className="tile in">
          <Icon icon={Location01Icon} className="i" />
          <div>
            <b>{d.summary}</b>
            {d.eta_min_range ? <span className="m">{t("checkout.address.eta", { min: d.eta_min_range[0], max: d.eta_min_range[1] })}</span> : null}
            {d.leave_at_door ? <span className="m">{t("checkout.address.leaveAtDoor")}</span> : null}
          </div>
          {locked ? null : <button type="button" className="btn w wb-sm press" onClick={() => setEditing(true)}>{t("checkout.address.change")}</button>}
        </div>
        {locked ? <p className="hint">{t("checkout.address.changeLocked")}</p> : null}
      </>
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

interface SavedProps {
  readonly saved: readonly AccountAddress[];
  readonly value: string | null;
  readonly disabled: boolean;
  readonly onPick: (id: string) => void;
}

/** Their saved addresses as joined rows (the design's .rg); choosing one fills the fields below. */
function SavedAddresses({ saved, value, disabled, onPick }: SavedProps) {
  const t = useT();
  const id = useId();
  return (
    <div>
      <p id={id} className="lbl">{t("checkout.address.saved")}</p>
      <RadioGroup.Root className="rg" aria-labelledby={id} value={value ?? ""} disabled={disabled} onValueChange={onPick}>
        {saved.map(savedRow).map((r) => (
          <RadioGroup.Item key={r.value} value={r.value} className="rg-r">
            <span className="mk" aria-hidden="true" />
            <span className="tx"><b>{r.label}</b>{r.note ? <span className="m">{r.note}</span> : null}</span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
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
  const doorId = useId();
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
    <form ref={form.formRef} method="post" onSubmit={submit} noValidate className="co-form co-addr">
      <p className="m">{t("checkout.address.lead")}</p>
      {saved.length > 0 ? <SavedAddresses saved={saved} value={chosen?.address_id ?? null} disabled={locked} onPick={pick} /> : null}
      <AddressFields form={form} disabled={locked} />
      <div className="swr">
        <div className="tx"><b id={doorId}>{t("checkout.address.leaveAtDoor")}</b></div>
        <KitSwitch checked={draft.leaveAtDoor} disabled={locked} labelledBy={doorId} onChange={(leaveAtDoor) => set({ leaveAtDoor })} />
      </div>
      <div className="co-acts">
        <CoButton type="submit" look="plate" busy={busy} disabled={locked}>{t("checkout.address.save")}</CoButton>
        {current ? <button type="button" className="btn wb-ghost press" disabled={busy} onClick={onCancel}>{t("checkout.address.keep")}</button> : null}
      </div>
      {current ? <p className="hint">{t("checkout.address.stillUsing", { address: current })}</p> : null}
    </form>
  );
}
