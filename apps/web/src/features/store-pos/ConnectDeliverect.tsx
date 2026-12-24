// Deliverect (02 §10.5): a company between many tills and ordering sites. The restaurant needs its own plan there, and the
// link starts on their side, so this shows what to do there and makes the one code that ties it to this restaurant.
"use client";
import type { DeliverectCode } from "@maple/contracts";
import { formatScheduled, useLocale, useT } from "@maple/i18n";
import { Banner, Button, Field, toast } from "@maple/ui";
import { useState } from "react";
import { posApi } from "./posApi.ts";
import { usePosAction } from "./usePosAction.ts";

const DELIVERECT_URL = "https://www.deliverect.com/";
/** Their own steps for adding a channel, linked from https://developers.deliverect.com/docs/managing-your-integration. */
const DELIVERECT_GUIDE_URL = "https://help.deliverect.com/en/articles/7979291-add-or-activate-stores";
const LINK = "underline underline-offset-4";

interface Props {
  readonly storeId: string; readonly timeZone: string; readonly codeUntil: string | null; readonly onSignIn: () => void;
  /** A code was made: the page starts to follow what Deliverect does with it. */
  readonly onCode: () => void;
}

export function ConnectDeliverect({ storeId, timeZone, codeUntil, onSignIn, onCode }: Props) {
  const t = useT();
  const locale = useLocale();
  const [made, setMade] = useState<DeliverectCode | null>(null);
  const { busy, run } = usePosAction(onSignIn);
  const time = (iso: string) => formatScheduled(iso, locale, timeZone);
  const make = () => run(async () => { setMade(await posApi.deliverectCode(storeId)); onCode(); });
  const copy = async (code: string) => {
    try { await navigator.clipboard.writeText(code); toast({ tone: "success", title: t("pos.deliverect.copied") }); }
    catch { toast({ tone: "danger", title: t("pos.deliverect.copyFailed") }); }
  };
  return (
    <div className="flex flex-col items-start gap-4">
      <Banner tone="info">
        <span className="font-medium">{t("pos.deliverect.plan.title")}</span>. {t("pos.deliverect.plan.body")}{" "}
        <a href={DELIVERECT_URL} target="_blank" rel="noopener noreferrer" className={LINK}>{t("pos.deliverect.plan.link")}</a>
      </Banner>
      <div className="flex max-w-[65ch] flex-col gap-2 text-[15px] text-ink-muted">
        <p className="font-medium text-ink">{t("pos.deliverect.steps.title")}</p>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5">
          {(["code", "add", "register", "publish"] as const).map((step) => <li key={step}>{t(`pos.deliverect.steps.${step}`)}</li>)}
        </ol>
        <a href={DELIVERECT_GUIDE_URL} target="_blank" rel="noopener noreferrer" className={LINK}>{t("pos.deliverect.steps.guide")}</a>
      </div>
      {made ? (
        <div className="flex w-full max-w-md flex-col gap-3">
          <Field label={t("pos.deliverect.codeLabel")} readOnly value={made.code} onFocus={(e) => e.target.select()} hint={t("pos.deliverect.until", { time: time(made.expires_at) })} />
          <Banner tone="warning">{t("pos.deliverect.secret")}</Banner>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void copy(made.code)}>{t("pos.deliverect.copy")}</Button>
            <Button variant="ghost" busy={busy} onClick={() => void make()}>{t("pos.deliverect.again")}</Button>
          </div>
        </div>
      ) : (
        <>
          {codeUntil ? <p role="status" className="max-w-[65ch] text-[15px] text-ink">{t("pos.deliverect.open", { time: time(codeUntil) })}</p> : null}
          <Button variant="primary" busy={busy} onClick={() => void make()}>{t(codeUntil ? "pos.deliverect.again" : "pos.deliverect.action")}</Button>
        </>
      )}
    </div>
  );
}
