// Before connecting: what Square will ask, and that Square may charge 1% when it doesn't take the payment (02 §10.3, §4.7 of
// the launch plan). The price is Square's, so the link goes to Square's own page.
"use client";
import { useT } from "@maple/i18n";
import { Banner, Button } from "@maple/ui";
import { posApi } from "./posApi.ts";
import { usePosAction } from "./usePosAction.ts";

export const SQUARE_FEES_URL = "https://developer.squareup.com/docs/payments-pricing";

export function ConnectSquare({ storeId, again = false, onSignIn }: { readonly storeId: string; readonly again?: boolean; readonly onSignIn: () => void }) {
  const t = useT();
  const { busy, run } = usePosAction(onSignIn);
  const go = () => run(async () => { window.location.assign((await posApi.connect(storeId)).authorize_url); });
  const button = <Button variant="primary" busy={busy} onClick={() => void go()}>{t(again ? "pos.connect.again" : "pos.connect.action")}</Button>;
  if (again) return button;
  return (
    <div className="flex flex-col items-start gap-4">
      <Banner tone="info">
        <span className="font-medium">{t("pos.fee.title")}</span>. {t("pos.fee.body")}{" "}
        <a href={SQUARE_FEES_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{t("pos.fee.link")}</a>
      </Banner>
      <p className="max-w-[65ch] text-[15px] text-ink-muted">{t("pos.connect.what")}</p>
      <p className="max-w-[65ch] text-sm text-ink-subtle">{t("pos.canceledSales")}</p>
      {button}
    </div>
  );
}
