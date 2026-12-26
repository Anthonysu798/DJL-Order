// /account (07 UX-008): the Profile page of the account settings. The API gives the name and a masked email and has no
// way to change either, so both are shown, not edited. Orders, addresses and cards have pages of their own; credits and
// invitations are linked from here, and the copy of the data, the deletion request and signing out stay on this page.
"use client";
import type { AccountView } from "@maple/contracts";
import { useT, type MessageKey } from "@maple/i18n";
import { ArrowRight01Icon, Icon, Invoice01Icon, Logout03Icon, Mail01Icon, PadlockIcon, Ticket01Icon, UserGroupIcon, type IconGlyph } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsFrame } from "../account-settings/index.ts";
import { useCustomer } from "../shop-shell/index.ts";
import { accountApi } from "./accountApi.ts";
import { DataPanel } from "./PrivacyPanel.tsx";
import "./styles/profile.css";

interface Props { readonly me: AccountView }

interface Way { readonly href: string; readonly title: MessageKey; readonly hint: MessageKey; readonly icon: IconGlyph }
/** What used to sit on this page and now has a page of its own. */
const WAYS: readonly Way[] = [
  { href: "/account/orders", title: "profile.more.orders", hint: "profile.more.ordersHint", icon: Invoice01Icon },
  { href: "/account/credits", title: "profile.more.credits", hint: "profile.more.creditsHint", icon: Ticket01Icon },
  { href: "/account/invite", title: "profile.more.invite", hint: "profile.more.inviteHint", icon: UserGroupIcon },
];

function Identity({ me }: Props) {
  const t = useT();
  return (
    <>
      <div className="wb-card wb-pad">
        <h3 className="wb-ch">{t("profile.name.title")}</h3>
        <dl className="pf-ro">
          <dt>{t("profile.name.label")}</dt>
          <dd className={me.name ? undefined : "pf-none"}>{me.name || t("profile.name.none")}</dd>
        </dl>
      </div>
      <div className="wb-card">
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={Mail01Icon} className="i" /></span>
          <div className="wb-tx"><b>{t("profile.email.title")}</b><span className="pf-any">{me.email_masked || t("profile.email.none")}</span></div>
        </div>
      </div>
      <p className="wb-foot"><Icon icon={PadlockIcon} className="i s" /><span>{t("profile.fixed")}</span></p>
    </>
  );
}

function Ways() {
  const t = useT();
  return (
    <>
      <h3 className="wb-ch2" id="pf-more">{t("profile.more.title")}</h3>
      <nav className="wb-card" aria-labelledby="pf-more">
        {WAYS.map((way) => (
          <Link key={way.href} href={way.href} className="wb-row pf-go">
            <span className="wb-ic" aria-hidden="true"><Icon icon={way.icon} className="i" /></span>
            <span className="wb-tx"><b>{t(way.title)}</b><span>{t(way.hint)}</span></span>
            <Icon icon={ArrowRight01Icon} className="i pf-chev" />
          </Link>
        ))}
      </nav>
    </>
  );
}

function SignOut() {
  const t = useT();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    await accountApi.signOut().catch(() => undefined);
    router.refresh(); // the server now answers 401 and this page becomes the sign-in form
    setLeaving(false);
  };
  return (
    <div className="wb-card pf-out">
      <div className="wb-row">
        <span className="wb-ic" aria-hidden="true"><Icon icon={Logout03Icon} className="i" /></span>
        <div className="wb-tx"><b>{t("profile.session.title")}</b><span>{t("profile.session.hint")}</span></div>
        <div className="wb-acts">
          <button type="button" className="btn w d press wb-sm" aria-disabled={leaving} aria-busy={leaving} onClick={() => void signOut()}>
            {leaving ? <span className="wb-spin" aria-hidden="true" /> : null}{t("account.signOut")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AccountPage({ me }: Props) {
  const t = useT();
  return (
    <SettingsFrame current="profile">
      <section className="wb-sec" aria-labelledby="pf-h">
        <h2 className="wb-sh" id="pf-h">{t("profile.title")}</h2>
        <p className="wb-sl">{t("profile.lead")}</p>
        <Identity me={me} />
        <Ways />
        <DataPanel deletion={me.deletion} />
        <SignOut />
      </section>
    </SettingsFrame>
  );
}

function Row() {
  return <div className="wb-row"><span className="sk pf-sk-i" /><div className="wb-tx"><span className="sk t" /><span className="sk t" /></div></div>;
}

/** While /account is being read. A visitor the frame already knows is signed out gets no settings frame: the sign-in
 * form comes next, and a frame that flashes first would promise a page they cannot see. */
export function AccountLoading() {
  const t = useT();
  const customer = useCustomer();
  const wait = <p className="cx-sr" role="status">{t("profile.loading")}</p>;
  if (customer === null) {
    return <main id="main" className="main" aria-busy="true">{wait}<div className="wb-pg pf-sk" aria-hidden="true"><span className="sk pf-sk-h" /><span className="sk t pf-sk-l" /></div></main>;
  }
  return (
    <SettingsFrame current="profile">
      <section className="wb-sec" aria-busy="true">
        {wait}
        <div className="pf-sk" aria-hidden="true">
          <span className="sk pf-sk-h" />
          <span className="sk t pf-sk-l" />
          <div className="wb-card wb-pad"><span className="sk t pf-sk-c" /><span className="sk pf-sk-f" /></div>
          <div className="wb-card"><Row /></div>
          <div className="wb-card pf-sk-g"><Row /><Row /><Row /></div>
        </div>
      </section>
    </SettingsFrame>
  );
}
