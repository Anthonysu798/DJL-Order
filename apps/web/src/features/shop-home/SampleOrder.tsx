// The offer, shown: one sentence somebody types, and the guest check it turns into. A fixed example, so its amounts are
// written here and only formatted: 2 × $6.25, the $1 fee, 13% HST.
import { formatCents, formatPercent, type Locale, type MessageKey, type MessageVars } from "@maple/i18n";
import { AmountRow } from "@maple/ui";

const SAMPLE = { quantity: 2, food: 1250, fee: 100, tax: 176, total: 1526, rate: 0.13 } as const;

export function SampleOrder({ t, locale }: { readonly t: (key: MessageKey, values?: MessageVars) => string; readonly locale: Locale }) {
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <figure aria-label={t("shop.home.slip")} className="flex w-full max-w-[460px] flex-col gap-5 md:justify-self-end">
      <p className="max-w-[24ch] self-end rounded-lg rounded-br-[4px] bg-sunken px-5 py-3 text-lg leading-snug text-ink">{t("shop.home.prompts.one")}</p>
      <dl className="m-paper m-torn px-6 pt-6 sm:px-8 sm:pt-8">
        <AmountRow className="text-lg text-ink" value={money(SAMPLE.food)} note={t("shop.home.slipOptions")}
          label={`${t("checkout.summary.quantity", { quantity: SAMPLE.quantity })} ${t("shop.home.slipItem")}`} />
        <AmountRow className="mt-6" label={t("common.money.serviceFee")} value={money(SAMPLE.fee)} />
        <AmountRow label={t("checkout.breakdown.taxLabel", { type: "HST", rate: formatPercent(SAMPLE.rate, locale) })} value={money(SAMPLE.tax)} />
        <AmountRow strong label={t("common.money.total")} value={money(SAMPLE.total)} />
      </dl>
    </figure>
  );
}
