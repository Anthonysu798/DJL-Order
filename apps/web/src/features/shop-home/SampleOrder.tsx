// Ordering from a chat, shown: one sentence somebody types, and the bill it turns into. A fixed example, so its amounts
// are written here and only formatted: 2 × $6.25, the $1 fee, 13% HST.
import { formatCents, formatPercent, type Locale, type MessageKey, type MessageVars } from "@maple/i18n";
import { AmountRow } from "@maple/ui";

const SAMPLE = { quantity: 2, food: 1250, fee: 100, tax: 176, total: 1526, rate: 0.13 } as const;

export function SampleOrder({ t, locale }: { readonly t: (key: MessageKey, values?: MessageVars) => string; readonly locale: Locale }) {
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <figure aria-label={t("shop.home.slip")} className="flex w-full flex-col gap-8 rounded-lg border border-line bg-surface p-5 sm:p-8">
      <p className="max-w-[30ch] self-end rounded-md bg-sunken px-4 py-3 text-base text-pretty text-ink">{t("shop.home.prompts.one")}</p>
      <dl>
        <AmountRow className="text-[17px] text-ink" value={money(SAMPLE.food)} note={t("shop.home.slipOptions")}
          label={`${t("checkout.summary.quantity", { quantity: SAMPLE.quantity })} ${t("shop.home.slipItem")}`} />
        <AmountRow className="mt-3 border-t border-line pt-4" label={t("common.money.serviceFee")} value={money(SAMPLE.fee)} />
        <AmountRow label={t("checkout.breakdown.taxLabel", { type: "HST", rate: formatPercent(SAMPLE.rate, locale) })} value={money(SAMPLE.tax)} />
        <AmountRow strong className="m-bottom-line mt-3" label={t("common.money.total")} value={money(SAMPLE.total)} />
      </dl>
    </figure>
  );
}
