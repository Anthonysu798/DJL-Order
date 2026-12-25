// /account/security: how a customer signs in, stated as it is (a code by email, no password), and signing out of this
// browser. Nothing here that the account does not have: no text-message codes, linked accounts or list of devices.
"use client";
import { useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, InformationCircleIcon, LaptopPhoneSyncIcon, Mail01Icon, ShieldUserIcon } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { accountApi } from "../account/index.ts";
import "./styles/prefs.css";

/** The same sign-out as the account page. If the request did not get through, the person is told they are still in. */
function useSignOut() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    setFailed(false);
    try {
      await accountApi.signOut();
      router.refresh(); // the page comes back as the sign-in form
    } catch {
      setFailed(true);
      setLeaving(false);
    }
  };
  return { leaving, failed, signOut };
}

export function SecurityPane({ email }: { readonly email: string | null }) {
  const t = useT();
  const heading = useId();
  const { leaving, failed, signOut } = useSignOut();
  return (
    <section className="wb-sec" aria-labelledby={heading}>
      <div className="wb-shero">
        <div className="wb-shero-t">
          <span className="wb-shi" aria-hidden="true"><Icon icon={ShieldUserIcon} className="i" /></span>
          <div><h2 className="wb-sh" id={heading}>{t("security.title")}</h2><p>{t("security.lead")}</p></div>
        </div>
      </div>

      <h3 className="wb-ch2">{t("security.codes.title")}</h3>
      <div className="wb-card">
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={Mail01Icon} className="i" /></span>
          <div className="wb-tx"><b>{t("security.codes.email")}</b><span>{email ?? t("security.codes.noEmail")}</span></div>
        </div>
      </div>
      <p className="wb-foot"><Icon icon={InformationCircleIcon} className="i s" /><span>{t("security.codes.note")}</span></p>

      <h3 className="wb-ch2">{t("security.device.title")}</h3>
      <div className="wb-card">
        <div className="wb-row wb-here">
          <span className="wb-ic" aria-hidden="true"><Icon icon={LaptopPhoneSyncIcon} className="i" /></span>
          <div className="wb-tx">
            <b>{t("security.device.name")}<span className="wb-tag"><i className="wb-live" aria-hidden="true" />{t("security.device.tag")}</span></b>
            <span>{t("security.device.body")}</span>
          </div>
          <div className="wb-acts">
            <button type="button" className="btn w d press wb-sm" aria-busy={leaving || undefined} aria-disabled={leaving || undefined} onClick={() => void signOut()}>
              {leaving ? <span className="wb-spin" aria-hidden="true" /> : null}{t("security.device.signOut")}
            </button>
          </div>
        </div>
      </div>
      <div aria-live="polite">{failed ? <p className="err"><Icon icon={AlertCircleIcon} className="i" />{t("security.device.failed")}</p> : null}</div>
    </section>
  );
}
