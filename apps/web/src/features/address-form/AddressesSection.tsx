// The frame of the addresses page inside the account settings (the approved Web-Settings-Addresses board): the heading
// with "Add address" beside it, the line under it, then the list. Also the page with nothing saved yet, and the shapes
// shown while the list is on its way. The settings frame around it draws the title, the menu and the <main>.
"use client";
import { useT } from "@maple/i18n";
import { Icon, MapsLocation01Icon, PlusSignIcon } from "@maple/ui";
import Link from "next/link";
import { useId, type ReactNode } from "react";
import "./styles/addresses.css";

export const ADDRESSES_HREF = "/account/addresses";
export const NEW_ADDRESS_HREF = "/account/addresses/new";

/** "Add address": white beside the heading, black (`strong`) in the empty page. */
export function AddAddressLink({ strong = false }: { readonly strong?: boolean }) {
  const t = useT();
  return (
    <Link href={NEW_ADDRESS_HREF} className={strong ? "btn k d press" : "btn w d press wb-sm"}>
      <Icon icon={PlusSignIcon} className="i s" />{t("places.add")}
    </Link>
  );
}

export function AddressesSection({ action, children }: { readonly action?: ReactNode; readonly children: ReactNode }) {
  const t = useT();
  const headingId = useId();
  return (
    <section className="wb-sec" aria-labelledby={headingId}>
      <div className="wb-sh-r"><h2 className="wb-sh" id={headingId}>{t("places.title")}</h2>{action}</div>
      <p className="wb-sl">{t("places.lead")}</p>
      {children}
    </section>
  );
}

/** Nothing saved yet. `canAdd` is false while the form is already open under it. */
export function NoAddresses({ canAdd }: { readonly canAdd: boolean }) {
  const t = useT();
  return (
    <div className="wb-card wb-empty">
      <span className="wb-ic" aria-hidden="true"><Icon icon={MapsLocation01Icon} className="i" /></span>
      <h3>{t("places.empty.title")}</h3>
      <p>{t("places.empty.body")}</p>
      {canAdd ? <AddAddressLink strong /> : null}
    </div>
  );
}

/** The list while it loads: the heading, the two lines under it and two rows, in the shapes of the real page. */
export function AddressesSkeleton() {
  const t = useT();
  return (
    <section className="wb-sec" aria-busy="true">
      <p className="cx-sr" role="status">{t("places.loading")}</p>
      <div aria-hidden="true">
        <span className="sk adr-sk-h" />
        <span className="sk t adr-sk-l" />
        <span className="sk t adr-sk-l" />
        <div className="wb-card">
          {[0, 1].map((n) => (
            <div key={n} className="wb-row">
              <span className="sk adr-sk-ic" />
              <div className="wb-tx"><span className="sk t adr-sk-n" /><span className="sk t adr-sk-a" /></div>
              <div className="wb-acts"><span className="sk adr-sk-b" /></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
