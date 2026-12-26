// /account/notifications: what is sent about an order (stated, not switched: it goes to the contact given at checkout,
// and alerts on a device are turned on per order on that order's page), and the one real choice: offers by email. That
// switch shows what the account holds and is never on unless the person turned it on (CASL).
"use client";
import { useLocale, useT } from "@maple/i18n";
import { AlertCircleIcon, Icon, Mail01Icon, MailSend01Icon, Megaphone01Icon, Notification01Icon, Tick02Icon } from "@maple/ui";
import { useId, useState } from "react";
import { accountApi } from "../account/index.ts";
import { useOnline } from "../connectivity/index.ts";
import { KitSwitch } from "../shop-kit/index.ts";
import "./styles/prefs.css";

/** Offers by email, saved as the account page saved it: shown at once, put back if the server did not take it. */
function useOffers(first: boolean) {
  const locale = useLocale();
  const [on, setOn] = useState(first);
  const [note, setNote] = useState<"saved" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const set = async (email: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    setOn(email);
    try {
      await accountApi.setOffers({ email, locale });
      setNote("saved");
    } catch {
      setOn(!email); // what the server still has
      setNote("failed");
    } finally {
      setBusy(false);
    }
  };
  return { on, note, busy, set };
}

function OrderUpdates() {
  const t = useT();
  return (
    <>
      <h3 className="wb-ch2">{t("alerts.order.title")}</h3>
      <p className="wb-cl">{t("alerts.order.lead")}</p>
      <div className="wb-card">
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={MailSend01Icon} className="i" /></span>
          <div className="wb-tx"><b>{t("alerts.order.auto")}</b><span>{t("alerts.order.autoBody")}</span></div>
          <span className="wb-tag g">{t("alerts.order.autoTag")}</span>
        </div>
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={Notification01Icon} className="i" /></span>
          <div className="wb-tx"><b>{t("alerts.order.device")}</b><span>{t("alerts.order.deviceBody")}</span></div>
        </div>
      </div>
      <p className="wb-foot"><Icon icon={Mail01Icon} className="i s" /><span>{t("alerts.order.receipts")}</span></p>
    </>
  );
}

export function NotificationsPane({ email, offers }: { readonly email: string | null; readonly offers: boolean }) {
  const t = useT();
  const heading = useId();
  const label = useId();
  const online = useOnline();
  const { on, note, busy, set } = useOffers(offers);
  return (
    <section className="wb-sec" aria-labelledby={heading}>
      <h2 className="wb-sh" id={heading}>{t("alerts.title")}</h2>
      <p className="wb-sl">{t("alerts.lead")}</p>
      <OrderUpdates />

      <h3 className="wb-ch2">{t("alerts.offers.title")}</h3>
      <p className="wb-cl">{t("alerts.offers.lead")}</p>
      <div className="wb-card">
        <div className="wb-row">
          <span className="wb-ic" aria-hidden="true"><Icon icon={Megaphone01Icon} className="i" /></span>
          <div className="wb-tx"><b id={label}>{t("alerts.offers.email")}</b><span>{email ?? t("alerts.offers.emailBody")}</span></div>
          <KitSwitch checked={on} labelledBy={label} aria-busy={busy || undefined} aria-disabled={online ? undefined : true} onChange={(next) => { if (online) void set(next); }} />
        </div>
      </div>
      <div className="wb-st" aria-live="polite">
        {!online ? <p className="no"><Icon icon={AlertCircleIcon} className="i s" />{t("alerts.offers.offline")}</p>
          : note === "saved" ? <p className="ok"><Icon icon={Tick02Icon} className="i s" />{t("alerts.offers.saved")}</p>
          : note === "failed" ? <p className="no"><Icon icon={AlertCircleIcon} className="i s" />{t("alerts.offers.failed")}</p> : null}
      </div>
    </section>
  );
}
