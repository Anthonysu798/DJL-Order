// Ordering from a chat, shown: one sentence somebody types, and the bill it turns into. A fixed example (chatOrderModel
// SAMPLE), marked as one; its amounts are only formatted here.
import { formatCents, formatPercent, type Locale, type MessageKey, type MessageVars } from "@maple/i18n";
import Image from "next/image";
import { SAMPLE } from "./chatOrderModel.ts";

interface Props { readonly t: (key: MessageKey, values?: MessageVars) => string; readonly locale: Locale }

export function SampleSlip({ t, locale }: Props) {
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <figure className="wb-card co-slip" aria-label={t("shop.home.slip")}>
      <div className="co-slip-h"><span className="wb-tag g">{t("chatOrder.example")}</span></div>
      <p className="co-say">{t("shop.home.prompts.one")}</p>
      <div className="ln">
        <span className="ln-ph">
          <Image src="/shop/categories/bubble-tea.png" alt="" width={52} height={52} />
          <span className="ln-q" aria-hidden="true">{SAMPLE.quantity}</span>
        </span>
        <span className="co-ln-tx">
          <b><span className="cx-sr">{t("checkout.summary.quantity", { quantity: SAMPLE.quantity })} </span>{t("shop.home.slipItem")}</b>
          <span className="m">{t("shop.home.slipOptions")}</span>
        </span>
        <span className="p">{money(SAMPLE.food)}</span>
      </div>
      <dl className="co-bill">
        <div className="bill-r"><dt>{t("common.money.serviceFee")}</dt><dd>{money(SAMPLE.fee)}</dd></div>
        <div className="bill-r"><dt>{t("checkout.breakdown.taxLabel", { type: "HST", rate: formatPercent(SAMPLE.rate, locale) })}</dt><dd>{money(SAMPLE.tax)}</dd></div>
        <div className="bill-t"><dt>{t("common.money.total")}</dt><dd>{money(SAMPLE.total)}</dd></div>
      </dl>
    </figure>
  );
}
