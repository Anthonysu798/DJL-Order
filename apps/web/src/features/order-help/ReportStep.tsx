// The first turn of the conversation: what went wrong (one of seven), the 911 line when it is an allergic reaction, and
// what the support team is about to receive. The words themselves are written in the message box below (Composer).
"use client";
import { useT } from "@maple/i18n";
import { Alert02Icon, BubbleChatIcon, HeadsetIcon, Icon, InformationCircleIcon, Tick02Icon } from "@maple/ui";
import type { CSSProperties, ReactNode } from "react";
import { CATEGORIES, CATEGORY_ICON, type IssueCategory } from "./issueWords.ts";

interface TopicsProps { readonly category: IssueCategory; readonly busy: boolean; readonly onCategory: (c: IssueCategory) => void }

/** Seven cards, one chosen. Real radio buttons under the cards, so arrow keys and screen readers work as they expect. */
function Topics({ category, busy, onCategory }: TopicsProps) {
  const t = useT();
  return (
    <div className="hc-tg" role="radiogroup" aria-labelledby="hc-question">
      {CATEGORIES.map((c, i) => (
        <label key={c} className={`hc-tp${c === "ALLERGY_REACTION" ? " hot" : ""}${i === CATEGORIES.length - 1 ? " last" : ""}`}>
          <input type="radio" name="hc-category" value={c} checked={category === c} disabled={busy} onChange={() => onCategory(c)} />
          <span className="ic" aria-hidden="true"><Icon icon={CATEGORY_ICON[c]} /></span>
          <span className="tx"><b>{t(`track.issue.category.${c}`)}</b><span>{t(`helpChat.topic.${c}`)}</span></span>
        </label>
      ))}
    </div>
  );
}

function Row({ label, filled, children, i }: { readonly label: string; readonly filled: boolean; readonly children: ReactNode; readonly i: number }) {
  return (
    <div className={filled ? "hc-sr" : "hc-sr todo"}>
      <dt><span className="hc-ok" style={{ "--i": i } as CSSProperties} aria-hidden="true">{filled ? <Icon icon={Tick02Icon} /> : null}</span>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export interface ReportStepProps extends TopicsProps {
  readonly store: string;
  readonly code: string | undefined;
  readonly text: string;
  readonly photoCount: number;
  /** A second report in the same visit can be put away again. */
  readonly onCancel?: () => void;
}

const PREVIEW_CHARS = 90;

/** What is about to go, as the team will read it. It fills in while the customer chooses and writes. */
function Preview({ store, code, category, text, photoCount, busy, onCancel }: ReportStepProps) {
  const t = useT();
  const words = text.trim();
  // Counted in characters, not bytes, so a Chinese sentence is never cut inside a character.
  const letters = [...words];
  const shown = letters.length > PREVIEW_CHARS ? `${letters.slice(0, PREVIEW_CHARS - 1).join("")}…` : words;
  return (
    <div className="hc-ho">
      <p className="hc-ho-top"><Icon icon={HeadsetIcon} className="i s" /><span>{t("helpChat.preview.to")}</span><span>{t(busy ? "helpChat.preview.sending" : "helpChat.preview.notSent")}</span></p>
      <div className="hc-ho-in">
        <h3>{t("helpChat.preview.lead")}</h3>
        <dl>
          <Row i={0} label={t("helpChat.preview.order")} filled>{code ? `${code}, ${store}` : store}</Row>
          <Row i={1} label={t("helpChat.preview.topic")} filled>{t(`track.issue.category.${category}`)}</Row>
          <Row i={2} label={t("helpChat.preview.message")} filled={Boolean(words)}>{words ? shown : t("helpChat.preview.empty")}</Row>
          <Row i={3} label={t("helpChat.preview.photos")} filled={photoCount > 0}>{photoCount > 0 ? t("helpChat.preview.photoCount", { quantity: photoCount }) : t("helpChat.preview.noPhotos")}</Row>
        </dl>
        <p className="hc-ho-note"><Icon icon={InformationCircleIcon} className="i s" /><span>{t("helpChat.preview.note")} {t("track.issue.refunds")}</span></p>
      </div>
      {onCancel ? <div className="hc-ho-ft"><button type="button" className="hc-ghost" disabled={busy} onClick={onCancel}>{t("common.actions.cancel")}</button></div> : null}
    </div>
  );
}

export function ReportStep(props: ReportStepProps) {
  const t = useT();
  return (
    <>
      <div className="hc-m wide">
        <div className="hc-b">
          <div className="hc-hero"><h2 id="hc-question">{t("track.issue.question")}</h2><p>{t("helpChat.hero.lead")}</p></div>
          <Topics category={props.category} busy={props.busy} onCategory={props.onCategory} />
        </div>
      </div>
      <div aria-live="assertive" className="hc-live">
        {props.category === "ALLERGY_REACTION" ? <div className="hc-urg" role="note"><Icon icon={Alert02Icon} className="i" /><p>{t("track.issue.emergency")}</p></div> : null}
      </div>
      <div className="hc-m">
        <span className="hc-av" aria-hidden="true"><Icon icon={BubbleChatIcon} /></span>
        <div className="hc-b"><p className="hc-t">{t("helpChat.preview.check")}</p><Preview {...props} /></div>
      </div>
    </>
  );
}
