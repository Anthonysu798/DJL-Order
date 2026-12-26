// One saved address in the list (the design's .wb-row): its picture, its name with the "Default" tag, where it is, and
// what can be done with it. The row shows the city and the first half of the postal code only; the street is read on
// the edit page and at checkout (06 §7). A name is the person's own text: it is drawn as text.
"use client";
import type { AccountAddress } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Icon } from "@maple/ui";
import Link from "next/link";
import { areaLine, labelKind } from "./addressLabel.ts";
import { ADDRESSES_HREF } from "./AddressesSection.tsx";
import { LABEL_ICON } from "./LabelPicker.tsx";
import "./styles/addresses.css";

/** What the buttons call an address: its label, or where it is when it has none. */
export const addressName = (a: AccountAddress): string => a.label?.trim() || areaLine(a);

interface Props {
  readonly address: AccountAddress;
  /** "Make default" for this row is on its way. */
  readonly busy: boolean;
  readonly onMakeDefault: () => void;
  readonly onRemove: () => void;
}

export function SavedAddressRow({ address: a, busy, onMakeDefault, onRemove }: Props) {
  const t = useT();
  const name = addressName(a);
  return (
    <li className="wb-row">
      <span className="wb-ic" aria-hidden="true"><Icon icon={LABEL_ICON[labelKind(a.label)]} className="i" /></span>
      <div className="wb-tx">
        <b>{a.label?.trim() || t("places.other")}{a.is_default ? <span className="wb-tag">{t("account.addresses.isDefault")}</span> : null}</b>
        <span>{areaLine(a)}</span>
        {a.line1 === null ? <span className="adr-gone">{t("account.addresses.unreadable")}</span> : null}
      </div>
      <div className="wb-acts">
        {a.is_default ? null : (
          <button type="button" className="btn wb-ghost press wb-sm" aria-busy={busy || undefined} aria-label={t("account.addresses.makeDefaultOne", { address: name })} onClick={onMakeDefault}>
            {busy ? <span className="wb-spin" aria-hidden="true" /> : null}{t("account.addresses.makeDefault")}
          </button>
        )}
        <Link href={`${ADDRESSES_HREF}/${a.address_id}`} className="btn w d press wb-sm" aria-label={t("account.addresses.editOne", { address: name })}>{t("account.addresses.edit")}</Link>
        <button type="button" className="btn wb-ghost press wb-sm wb-red" aria-label={t("account.addresses.removeOne", { address: name })} onClick={onRemove}>{t("account.addresses.remove")}</button>
      </div>
    </li>
  );
}
