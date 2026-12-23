// /account/addresses/new and /account/addresses/[id]: add or change one address. `?return=chat` (06 §7) means an assistant sent the person here because a
// street address is never typed in a chat, so the last word is "go back to your chat".
"use client";
import type { AccountAddress } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { Banner, Button, buttonVariants, Field, Panel } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AddressFields, draftFrom, useAddressForm } from "../address-form/index.ts";
import { ApiFailure } from "../api/index.ts";
import { accountApi } from "./accountApi.ts";

function problemKey(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "account.addresses.failed";
  if (e.code === "ADDRESS_NOT_FOUND") return "account.addresses.notFound";
  if (e.code === "ADDRESS_NOT_PRECISE") return "account.addresses.notPrecise";
  if (e.code === "RATE_LIMITED") return "account.addresses.limited";
  if (e.details["field"] === "limit") return "account.addresses.full";
  return "account.addresses.failed";
}

export function AddressEditor({ fromChat = false, address }: { readonly fromChat?: boolean; readonly address?: AccountAddress }) {
  const t = useT();
  const router = useRouter();
  const form = useAddressForm(address ? draftFrom(address) : undefined);
  const [label, setLabel] = useState(address?.label ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const body = form.check();
    if (!body) return;
    setBusy(true);
    setProblem(null);
    try {
      const { line1, line2, city, province, postal_code, notes } = body;
      const next = { label: label.trim() || null, line1, line2, city, province, postal_code, notes };
      await (address ? accountApi.editAddress(address.address_id, next) : accountApi.addAddress(next));
      if (fromChat) { setSaved(true); return; }
      router.push("/account");
      router.refresh();
    } catch (e) {
      setProblem(problemKey(e));
      setBusy(false);
    }
  };
  return (
    <main id="main" className="mx-auto flex w-full max-w-[620px] flex-1 flex-col gap-6 px-4 py-8 pb-16 sm:px-6 sm:py-12">
      <h1 className="font-display text-[30px] leading-tight font-medium text-ink sm:text-[36px]">{t(address ? "account.addresses.editTitle" : "account.addresses.add")}</h1>
      {saved ? <div role="status"><Banner tone="info">{t("account.addresses.savedChat")}</Banner></div> : (
        <Panel description={t("account.addresses.lead")}>
          <form ref={form.formRef} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
            <Field name="label" label={t("account.addresses.label")} hint={t("account.addresses.labelHint")} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
            <AddressFields form={form} disabled={busy} />
            {problem ? <p role="alert" className="text-sm text-danger">{t(problem)}</p> : null}
            <Button type="submit" variant="primary" size="lg" busy={busy} className="w-fit">{t("account.addresses.save")}</Button>
          </form>
        </Panel>
      )}
      <Link href="/account" className={`${buttonVariants({ variant: "ghost" })} w-fit`}>{t("account.addresses.back")}</Link>
    </main>
  );
}
