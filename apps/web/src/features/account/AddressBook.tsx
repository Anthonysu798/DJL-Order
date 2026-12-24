// Saved addresses (07 UX-008). The street line is shown only here, to its owner; assistants see label and city (06 §7).
"use client";
import type { AccountAddress } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, buttonVariants, Section } from "@maple/ui";
import Link from "next/link";
import { useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { accountApi } from "./accountApi.ts";

export function AddressBook({ first }: { readonly first: readonly AccountAddress[] }) {
  const t = useT();
  const [list, setList] = useState(first);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<"removed" | "madeDefault" | "failed" | null>(null);
  const makeDefault = async (id: string) => {
    setBusy(id);
    setNote(null);
    try {
      await accountApi.makeDefault(id);
      setList((x) => x.map((a) => ({ ...a, is_default: a.address_id === id })));
      setNote("madeDefault");
    } catch {
      setNote("failed");
    } finally {
      setBusy(null);
    }
  };
  const remove = async (id: string) => {
    setBusy(id);
    setNote(null);
    try {
      // Already gone (another tab) is the result the person wanted.
      await accountApi.removeAddress(id).catch((e: unknown) => { if (!(e instanceof ApiFailure && e.status === 404)) throw e; });
      setList((x) => x.filter((a) => a.address_id !== id));
      setNote("removed");
    } catch {
      setNote("failed");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section title={t("account.addresses.title")} description={t("account.addresses.lead")}>
      {list.length === 0 ? <p className="text-[15px] text-ink-muted">{t("account.addresses.empty")}</p> : (
        <ul className="-mt-3 divide-y divide-line">
          {list.map((a) => {
            const street = a.line1 ? [a.line1, a.line2].filter(Boolean).join(", ") : null;
            const name = a.label ?? street ?? a.city;
            return (
              <li key={a.address_id} className="py-3">
                <div className="min-w-0 text-[15px] break-words text-ink-muted">
                  {a.label ? <p className="font-medium text-ink">{a.label}</p> : null}
                  {a.is_default ? <p className="text-sm font-medium text-ink">{t("account.addresses.isDefault")}</p> : null}
                  <p className={a.label ? undefined : "text-ink"}>{street ?? t("account.addresses.unreadable")}</p>
                  <p>{a.city}, {a.province} {a.postal_code}</p>
                  {a.notes ? <p className="text-sm text-ink-subtle">{a.notes}</p> : null}
                </div>
                <div className="-ml-4 mt-1 flex flex-wrap">
                  <Link href={`/account/addresses/${a.address_id}`} aria-label={t("account.addresses.editOne", { address: name })}
                    className={`${buttonVariants({ variant: "ghost", shape: "key" })} min-h-11`}>{t("account.addresses.edit")}</Link>
                  {a.is_default ? null : (
                    <Button variant="ghost" shape="key" className="min-h-11" disabled={busy !== null} aria-label={t("account.addresses.makeDefaultOne", { address: name })}
                      onClick={() => void makeDefault(a.address_id)}>{t("account.addresses.makeDefault")}</Button>
                  )}
                  <Button variant="ghost" shape="key" className="min-h-11" busy={busy === a.address_id} disabled={busy !== null} aria-label={t("account.addresses.removeOne", { address: name })}
                    onClick={() => void remove(a.address_id)}>{t("account.addresses.remove")}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className={note ? "mt-2 text-sm text-ink-muted" : "sr-only"}>{note ? t(`account.addresses.${note}`) : ""}</p>
      <Link href="/account/addresses/new" className={`${buttonVariants({ variant: "secondary", shape: "key" })} mt-4 w-fit`}>{t("account.addresses.add")}</Link>
    </Section>
  );
}
