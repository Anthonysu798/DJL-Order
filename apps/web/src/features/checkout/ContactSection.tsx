// Guest contact (03 §5.2 step 2): first name + last initial, email (required), phone (optional for pickup), and a
// SEPARATE, UNCHECKED marketing checkbox (CHK-007, CASL). Labels inside the fields, autocomplete, errors linked
// (UX-006-5). Drawn inside the "Your details" step, with the kit's fields.
"use client";
import type { CheckoutContactBody, CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { KitField } from "../shop-kit/index.ts";
import { CoButton, CoNotice } from "./CheckoutControls.tsx";
import { EMPTY_CONTACT, validateContact, type ContactDraft, type ContactErrorKey, type ContactField } from "./contactForm.ts";

interface Props {
  readonly review: CheckoutReview;
  readonly locked: boolean;
  readonly busy: boolean;
  readonly onSave: (body: CheckoutContactBody, done: () => void) => void;
}

const ORDER: readonly ContactField[] = ["firstName", "lastInitial", "email", "phone"];

export function ContactSection({ review, locked, busy, onSave }: Props) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  if (!review.needs_contact && review.contact && !editing) {
    return (
      <div className="co-row">
        <div><p>{t("checkout.contact.as", { name: review.contact.display_name, email: review.contact.email_masked })}</p></div>
        {locked ? null : <button type="button" className="btn wb-ghost wb-sm press" onClick={() => setEditing(true)}>{t("checkout.contact.change")}</button>}
      </div>
    );
  }
  return <ContactForm phoneRequired={review.quote.fulfillment === "DELIVERY"} locked={locked} busy={busy} onSave={(b) => onSave(b, () => setEditing(false))} />;
}

/** Never ticked beforehand: it is consent (AGENTS §5, CASL). */
function MarketingBox({ checked, disabled, onChange }: { readonly checked: boolean; readonly disabled: boolean; readonly onChange: (on: boolean) => void }) {
  const t = useT();
  return (
    <button type="button" role="checkbox" aria-checked={checked} disabled={disabled} className="ck" onClick={() => onChange(!checked)}>
      <span className="bx"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
      <span>{t("checkout.contact.marketing")}</span>
    </button>
  );
}

function ContactForm({ phoneRequired, locked, busy, onSave }: { readonly phoneRequired: boolean; readonly locked: boolean; readonly busy: boolean; readonly onSave: (b: CheckoutContactBody) => void }) {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<ContactDraft>(EMPTY_CONTACT);
  const [errors, setErrors] = useState<Partial<Record<ContactField, ContactErrorKey>>>({});
  const set = (patch: Partial<ContactDraft>) => setDraft((d) => ({ ...d, ...patch }));
  // The server drew this form, so the browser may have filled it in (autofill, a reload) before React was listening.
  useEffect(() => {
    const filled = [...new FormData(formRef.current ?? undefined)].filter(([name, v]) => name in EMPTY_CONTACT && name !== "marketing" && v !== "");
    if (filled.length > 0) setDraft((d) => ({ ...d, ...Object.fromEntries(filled) }));
  }, []);
  const err = (f: ContactField) => (errors[f] ? t(`checkout.contact.errors.${errors[f]}`) : undefined);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = validateContact(draft, phoneRequired);
    if (!r.ok) {
      setErrors(r.errors);
      const first = ORDER.find((f) => r.errors[f]);
      const el = first ? formRef.current?.elements.namedItem(first) : null;
      if (el instanceof HTMLInputElement) el.focus();
      return;
    }
    setErrors({});
    onSave(r.body);
  };

  const hasErrors = Object.keys(errors).length > 0;
  return (
    <form ref={formRef} method="post" onSubmit={submit} noValidate className="co-form">
      <p className="m">{t("checkout.contact.lead")}</p>
      {hasErrors ? <CoNotice tone="danger" role="alert">{t("checkout.contact.errors.summary")}</CoNotice> : null}
      <div className="co-name">
        <KitField name="firstName" label={t("checkout.contact.firstName")} autoComplete="given-name" required maxLength={40} disabled={locked}
          value={draft.firstName} onChange={(e) => set({ firstName: e.target.value })} error={err("firstName")} hint={t("checkout.contact.lastInitialHint")} />
        <KitField name="lastInitial" label={t("checkout.contact.lastInitial")} autoComplete="off" required maxLength={2} disabled={locked}
          value={draft.lastInitial} onChange={(e) => set({ lastInitial: e.target.value })} error={err("lastInitial")} />
      </div>
      <div className="two">
        <KitField name="email" type="email" inputMode="email" label={t("checkout.contact.email")} autoComplete="email" required maxLength={254} disabled={locked}
          value={draft.email} onChange={(e) => set({ email: e.target.value })} error={err("email")} hint={t("checkout.contact.emailHint")} />
        <KitField name="phone" type="tel" inputMode="tel" label={phoneRequired ? t("checkout.contact.phone") : t("checkout.contact.phoneOptional")} autoComplete="tel"
          required={phoneRequired} maxLength={20} disabled={locked} value={draft.phone} onChange={(e) => set({ phone: e.target.value })}
          error={err("phone")} hint={t("checkout.contact.phoneHint")} />
      </div>
      {/* TODO(product): final CASL consent wording + sender identification from legal (CHK-007). */}
      <MarketingBox checked={draft.marketing} disabled={locked} onChange={(marketing) => set({ marketing })} />
      <div className="co-acts"><CoButton type="submit" look="plate" busy={busy} disabled={locked}>{t("checkout.contact.save")}</CoButton></div>
    </form>
  );
}
