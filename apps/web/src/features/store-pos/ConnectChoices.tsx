// No till yet: Square and Deliverect side by side, each with whom it is for and what it costs or needs.
"use client";
import type { PosLinkView } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { ConnectDeliverect } from "./ConnectDeliverect.tsx";
import { ConnectSquare } from "./ConnectSquare.tsx";
import { TILL_NAME } from "./posApi.ts";

interface Props { readonly storeId: string; readonly timeZone: string; readonly view: PosLinkView; readonly onSignIn: () => void; readonly onCode: () => void }

export function ConnectChoices({ storeId, timeZone, view, onSignIn, onCode }: Props) {
  const t = useT();
  const has = (p: PosLinkView["can_connect"][number]) => view.can_connect.includes(p);
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
      {has("SQUARE") ? (
        <section aria-labelledby="pos-square" className="flex min-w-0 flex-col gap-3">
          <h3 id="pos-square" className="text-[17px] font-semibold text-ink">{TILL_NAME.SQUARE}</h3>
          <p className="max-w-[65ch] text-[15px] text-ink">{t("pos.squareFor")}</p>
          <ConnectSquare storeId={storeId} onSignIn={onSignIn} />
        </section>
      ) : null}
      {has("DELIVERECT") ? (
        <section aria-labelledby="pos-deliverect" className="flex min-w-0 flex-col gap-3">
          <h3 id="pos-deliverect" className="text-[17px] font-semibold text-ink">{TILL_NAME.DELIVERECT}</h3>
          <p className="max-w-[65ch] text-[15px] text-ink">{t("pos.deliverect.for")}</p>
          <ConnectDeliverect storeId={storeId} timeZone={timeZone} codeUntil={view.code_until} onSignIn={onSignIn} onCode={onCode} />
        </section>
      ) : null}
    </div>
  );
}
