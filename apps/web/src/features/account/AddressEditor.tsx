// The addresses page of the account settings (the approved Web-Settings-Addresses board): the saved list and, under
// it, the form to add an address or change one. The three addresses are three states of this one page:
// /account/addresses (`closed`), /account/addresses/new and /account/addresses/[id] (`address`). `?return=chat`
// (06 §7) means an assistant sent the person here because a street address is never typed in a chat, so the last word
// is "go back to your chat". "Make this my default" is a second call after the save: the API has no way to do both at once.
"use client";
import type { AccountAddress } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { AlertCircleIcon, Cancel01Icon, Icon, Tick02Icon, toast } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  AddressFields, ADDRESSES_HREF, AddressesSection, choiceFrom, draftFrom, firstFreeKind, LabelPicker, labelToSave, useAddressForm, type LabelChoice,
} from "../address-form/index.ts";
import { ApiFailure } from "../api/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { accountApi } from "./accountApi.ts";
import { AddressBook } from "./AddressBook.tsx";

function problemKey(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "account.addresses.failed";
  if (e.code === "ADDRESS_NOT_FOUND") return "account.addresses.notFound";
  if (e.code === "ADDRESS_NOT_PRECISE") return "account.addresses.notPrecise";
  if (e.code === "RATE_LIMITED") return "account.addresses.limited";
  if (e.details["field"] === "limit") return "account.addresses.full";
  return "account.addresses.failed";
}

interface Props {
  readonly fromChat?: boolean;
  /** The address to change; without one the form adds an address. */
  readonly address?: AccountAddress;
  /** The person's saved addresses, drawn as the list above the form. */
  readonly saved?: readonly AccountAddress[];
  /** The list alone, with "Add address" beside the heading. */
  readonly closed?: boolean;
}
type FormProps = Pick<Props, "address"> & { readonly fromChat: boolean; readonly saved: readonly AccountAddress[] };

/** The form's state and its save. After a save the button stays busy until the list page takes over. */
function useAddressSave({ fromChat, address, saved }: FormProps) {
  const t = useT();
  const router = useRouter();
  const online = useOnline();
  const form = useAddressForm(address ? draftFrom(address) : undefined);
  const [label, setLabel] = useState<LabelChoice>(() => (address ? choiceFrom(address.label) : { kind: firstFreeKind(saved), name: "" }));
  const [asDefault, setAsDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [done, setDone] = useState(false);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    const body = form.check();
    if (!body) return;
    if (!online) { setProblem("places.offline"); return; }
    setBusy(true);
    setProblem(null);
    try {
      const { line1, line2, city, province, postal_code, notes } = body;
      const next = { label: labelToSave(label, (kind) => t(`places.label.${kind}`), address?.label), line1, line2, city, province, postal_code, notes };
      const { address_id } = await (address ? accountApi.editAddress(address.address_id, next) : accountApi.addAddress(next));
      // The address is saved by now, so a failure here is told as that and nothing is asked twice.
      const madeDefault = !asDefault || await accountApi.makeDefault(address_id).then(() => true, () => false);
      if (!madeDefault) toast({ tone: "danger", title: t("places.savedNotDefault") });
      if (fromChat) { setDone(true); router.refresh(); return; }
      if (madeDefault) toast({ tone: "success", title: t(address ? "places.updated" : "places.saved") });
      router.push(ADDRESSES_HREF);
      router.refresh();
    } catch (e) {
      setProblem(problemKey(e));
      setBusy(false);
    }
  };
  return { form, label, setLabel, asDefault, setAsDefault, busy, problem, done, online, submit };
}

function AddressForm(props: FormProps) {
  const t = useT();
  const { address } = props;
  const s = useAddressSave(props);
  const { formRef } = s.form;
  // As in the design, the form opens with the cursor in the street field (it sits under the list).
  useEffect(() => {
    const street = formRef.current?.elements.namedItem("line1");
    if (street instanceof HTMLInputElement) street.focus();
  }, [formRef]);
  if (s.done) {
    return (
      <div className="wb-card wb-pad adr-done" role="status">
        <span className="wb-ic" aria-hidden="true"><Icon icon={Tick02Icon} className="i" /></span>
        <div><p>{t("account.addresses.savedChat")}</p><Link href={ADDRESSES_HREF} className="back-l">{t("places.back")}</Link></div>
      </div>
    );
  }
  const notice: MessageKey | null = s.problem ?? (s.online ? null : "places.offline");
  // method="post": sent before React runs, a street address must not end up in the web address (AGENTS §5).
  return (
    <form ref={formRef} method="post" noValidate onSubmit={(e) => void s.submit(e)} className="wb-card wb-pad adr-form" aria-labelledby="adr-form-title">
      <h3 className="wb-ch" id="adr-form-title">{t(address ? "account.addresses.editTitle" : "places.add")}</h3>
      <Link href={ADDRESSES_HREF} className="rnd press" aria-label={t("places.close")}><Icon icon={Cancel01Icon} className="i" /></Link>
      <LabelPicker value={s.label} onChange={s.setLabel} disabled={s.busy} />
      <AddressFields form={s.form} disabled={s.busy} />
      {address?.is_default ? null : (
        <button type="button" className="ck" role="checkbox" aria-checked={s.asDefault} disabled={s.busy} onClick={() => s.setAsDefault((on) => !on)}>
          <span className="bx"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" /></svg></span>
          <span><span className="adr-ck-t">{t("places.makeDefault.label")}</span><span className="m">{t("places.makeDefault.hint")}</span></span>
        </button>
      )}
      {notice ? <p className="alert" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t(notice)}</span></p> : null}
      <div className="wb-act">
        <button type="submit" className="btn k d press" aria-busy={s.busy || undefined} aria-disabled={s.busy || undefined}>
          {s.busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t(s.busy ? "places.saving" : "account.addresses.save")}
        </button>
        <Link href={ADDRESSES_HREF} className="btn wb-ghost press">{t("common.actions.cancel")}</Link>
      </div>
    </form>
  );
}

export function AddressEditor({ fromChat = false, address, saved, closed = false }: Props) {
  const form = closed ? null : <AddressForm key={address?.address_id ?? "new"} fromChat={fromChat} address={address} saved={saved ?? []} />;
  // Without the list (nothing gave it), the form stands alone under the heading.
  if (!saved) return <AddressesSection>{form}</AddressesSection>;
  return <AddressBook first={saved} formOpen={!closed} editingId={address?.address_id}>{form}</AddressBook>;
}
