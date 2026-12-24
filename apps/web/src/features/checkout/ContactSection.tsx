// Guest contact (03 §5.2 step 2): first name + last initial, email (required), phone (optional for pickup), and a
// SEPARATE, UNCHECKED marketing checkbox (CHK-007, CASL). Visible labels, autocomplete, errors linked (UX-006-5).
"use client";
import type { CheckoutContactBody, CheckoutReview } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, CheckRow, Field, Section } from "@maple/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PART } from "../plain-page/index.ts";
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
      <Section className={PART} title={t("checkout.contact.title")}
        actions={locked ? undefined : <Button variant="ghost" shape="key" flush="end" onClick={() => setEditing(true)}>{t("checkout.contact.change")}</Button>}>
        <p className="text-[15px] break-words text-ink">{t("checkout.contact.as", { name: review.contact.display_name, email: review.contact.email_masked })}</p>
      </Section>
    );
  }
  return <ContactForm phoneRequired={review.quote.fulfillment === "DELIVERY"} locked={locked} busy={busy} onSave={(b) => onSave(b, () => setEditing(false))} />;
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
    <Section className={PART} title={t("checkout.contact.title")} description={t("checkout.contact.lead")}>
      <form ref={formRef} method="post" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {hasErrors ? <p role="alert" className="m-fault">{t("checkout.contact.errors.summary")}</p> : null}
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-x-3">
          <Field name="firstName" label={t("checkout.contact.firstName")} autoComplete="given-name" required maxLength={40} disabled={locked}
            value={draft.firstName} onChange={(e) => set({ firstName: e.target.value })} error={err("firstName")} hint={t("checkout.contact.lastInitialHint")} />
          <Field name="lastInitial" label={t("checkout.contact.lastInitial")} autoComplete="off" required maxLength={2} disabled={locked}
            value={draft.lastInitial} onChange={(e) => set({ lastInitial: e.target.value })} error={err("lastInitial")} />
        </div>
        <Field name="email" type="email" inputMode="email" label={t("checkout.contact.email")} autoComplete="email" required maxLength={254} disabled={locked}
          value={draft.email} onChange={(e) => set({ email: e.target.value })} error={err("email")} hint={t("checkout.contact.emailHint")} />
        <Field name="phone" type="tel" inputMode="tel" label={phoneRequired ? t("checkout.contact.phone") : t("checkout.contact.phoneOptional")} autoComplete="tel"
          required={phoneRequired} maxLength={20} disabled={locked} value={draft.phone} onChange={(e) => set({ phone: e.target.value })}
          error={err("phone")} hint={t("checkout.contact.phoneHint")} inputClassName="max-w-60" />
        {/* TODO(product): final CASL consent wording + sender identification from legal (CHK-007). */}
        <CheckRow name="marketing" label={t("checkout.contact.marketing")} checked={draft.marketing} disabled={locked} onChange={(marketing) => set({ marketing })} />
        <div><Button type="submit" variant="secondary" shape="key" busy={busy} disabled={locked}>{t("checkout.contact.save")}</Button></div>
      </form>
    </Section>
  );
}
