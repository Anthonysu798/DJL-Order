// Saved addresses (07 UX-008) as the approved Web-Settings-Addresses board draws them: one card of rows, each with
// "Make default", "Edit" and "Remove". Removing asks first, in a dialog, because nothing brings an address back. The
// street is not in this list; assistants see label and city only (06 §7). The form to add or change one is a page of
// its own (AddressEditor), drawn under the list as `children`.
"use client";
import type { AccountAddress } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, InformationCircleIcon, toast } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AddAddressLink, ADDRESSES_HREF, AddressesSection, addressName, NoAddresses, SavedAddressRow } from "../address-form/index.ts";
import { ApiFailure } from "../api/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { KitDialog } from "../shop-kit/index.ts";
import { accountApi } from "./accountApi.ts";

/** What the API keeps for one person (core MAX_SAVED_ADDRESSES). */
const MAX_ADDRESSES = 20;

interface Props {
  readonly first: readonly AccountAddress[];
  /** The form is open under the list: "Add address" is not offered a second time. */
  readonly formOpen?: boolean;
  /** The address the open form is changing. Removing it from the list closes the form. */
  readonly editingId?: string;
  /** The form card, under the list. */
  readonly children?: ReactNode;
}

type Problem = "account.addresses.failed" | "places.offline";

/** The list and what can be done to it. Nothing is drawn as changed before the API says it is. */
function useAddressBook(first: readonly AccountAddress[], editingId: string | undefined) {
  const t = useT();
  const router = useRouter();
  const online = useOnline();
  const [list, setList] = useState(first);
  // A fresh list from the server (after a save elsewhere on the page) replaces what this one held.
  const [seen, setSeen] = useState(first);
  if (seen !== first) { setSeen(first); setList(first); }
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<AccountAddress | null>(null);
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const makeDefault = async (id: string) => {
    if (busy !== null) return;
    if (!online) { toast({ tone: "danger", title: t("places.offline") }); return; }
    setBusy(id);
    try {
      await accountApi.makeDefault(id);
      setList((x) => x.map((a) => ({ ...a, is_default: a.address_id === id })));
      toast({ tone: "success", title: t("account.addresses.madeDefault") });
    } catch {
      toast({ tone: "danger", title: t("account.addresses.failed") });
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    if (!asking || removing) return;
    if (!online) { setProblem("places.offline"); return; }
    const id = asking.address_id;
    setRemoving(true);
    setProblem(null);
    try {
      // Already gone (another tab) is the result the person wanted.
      await accountApi.removeAddress(id).catch((e: unknown) => { if (!(e instanceof ApiFailure && e.status === 404)) throw e; });
      setList((x) => x.filter((a) => a.address_id !== id));
      setAsking(null);
      toast({ tone: "success", title: t("account.addresses.removed") });
      if (id === editingId) router.replace(ADDRESSES_HREF);
    } catch {
      setProblem("account.addresses.failed");
    } finally {
      setRemoving(false);
    }
  };
  const ask = (a: AccountAddress | null) => { setProblem(null); setAsking(a); };
  return { list, busy, asking, removing, problem, makeDefault, remove, ask };
}

export function AddressBook({ first, formOpen = false, editingId, children }: Props) {
  const t = useT();
  const book = useAddressBook(first, editingId);
  const { list, asking, removing, problem } = book;
  const full = list.length >= MAX_ADDRESSES;
  return (
    <AddressesSection action={formOpen || full ? null : <AddAddressLink />}>
      {list.length === 0 ? <NoAddresses canAdd={!formOpen} /> : (
        <ul className="wb-card">
          {list.map((a) => (
            <SavedAddressRow key={a.address_id} address={a} busy={book.busy === a.address_id}
              onMakeDefault={() => void book.makeDefault(a.address_id)} onRemove={() => book.ask(a)} />
          ))}
        </ul>
      )}
      {full && !formOpen ? <p className="adr-full"><Icon icon={InformationCircleIcon} className="i s" /><span>{t("account.addresses.full")}</span></p> : null}
      {children}
      <KitDialog confirm open={asking !== null} onOpenChange={(open) => { if (!open) book.ask(null); }} busy={removing} closeLabel={t("common.actions.close")}
        title={t("places.remove.title")} description={asking ? t("places.remove.body", { address: addressName(asking) }) : undefined}
        footer={<>
          <button type="button" className="btn w d press" disabled={removing} onClick={() => book.ask(null)}>{t("places.remove.keep")}</button>
          <button type="button" className="btn wb-danger press" aria-busy={removing || undefined} onClick={() => void book.remove()}>
            {removing ? <span className="wb-spin" aria-hidden="true" /> : null}{t("account.addresses.remove")}
          </button>
        </>}>
        {problem ? <p className="alert" role="alert"><Icon icon={AlertCircleIcon} className="i" /><span>{t(problem)}</span></p> : null}
      </KitDialog>
    </AddressesSection>
  );
}
