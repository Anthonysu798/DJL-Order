// The bar over the conversation: back to the order (on a phone), what this is, and who answers. Nothing here is called
// an assistant, because there is none: a person on the support team reads every report.
"use client";
import { useT } from "@maple/i18n";
import { ArrowLeft01Icon, HeadsetIcon, Icon, PlusSignIcon } from "@maple/ui";
import Link from "next/link";

export interface HelpHeadProps {
  readonly orderId: string;
  /** Offered once something was reported and the message box is answering it. */
  readonly onAnother?: () => void;
}

export function HelpHead({ orderId, onAnother }: HelpHeadProps) {
  const t = useT();
  return (
    <header className="hc-hd">
      <Link className="rnd plate press hc-back" href={`/o/${orderId}`} aria-label={t("track.issue.back")}><Icon icon={ArrowLeft01Icon} className="i" /></Link>
      <span className="hc-mark" aria-hidden="true"><Icon icon={HeadsetIcon} className="i" /></span>
      <div className="hc-ti">
        <h1 id="hc-title">{t("track.issue.title")}</h1>
        <p><span className="hc-lg">{t("helpChat.lead")}</span><span className="hc-sm">{t("helpChat.leadShort")}</span></p>
      </div>
      {onAnother ? (
        <button type="button" className="btn w d press hc-new" onClick={onAnother} aria-label={t("track.support.another")}><Icon icon={PlusSignIcon} className="i s" /><span>{t("track.support.another")}</span></button>
      ) : null}
    </header>
  );
}
