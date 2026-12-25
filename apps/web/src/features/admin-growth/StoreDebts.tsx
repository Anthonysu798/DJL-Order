// What we owe each restaurant for credits, and writing down the e-Transfer that pays it: one person asks, a second approves (EC-264). The money itself is sent by
// hand, from the bank; nothing here moves any.
"use client";
import type { AdminGrowth, StoreCreditRow } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, Field, Notice, Panel } from "@maple/ui";
import { useState } from "react";
import { ConfirmSheet, ListFoot, ListSearch, useAdminAction, useListSearch } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, ConsoleEmpty } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { centsToInput, parsePriceToCents } from "../price-input/index.ts";
import { MAX_REASON, type PartProps } from "./sheetProps.ts";

function PaidOut({ store, onChanged, onStale, onClose }: Omit<PartProps, "data"> & { readonly store: StoreCreditRow; readonly onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const action = useAdminAction(onStale);
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState(centsToInput(store.owed_cents, locale));
  const cents = parsePriceToCents(amount);
  const ok = cents !== null && cents > 0 && cents <= store.owed_cents;
  const number = reference.toUpperCase().replace(/[\s-]/g, "");
  const known = /^[A-Z0-9]{6,40}$/.test(number);
  return (
    <ConfirmSheet title={t("growthConsole.stores.paidTitle", { store: store.store_name })} effect={t("growthConsole.stores.paidEffect", { owed: formatCents(store.owed_cents, locale) })} confirm={t("growthConsole.terms.ask")}
      ask="reason" max={MAX_REASON} ready={ok && known} done={t("growthConsole.did.asked")} action={action} onClose={onClose}
      onConfirm={async (note) => onChanged(await apiCall<AdminGrowth>("POST", `/v1/admin/growth/stores/${store.store_id}/paid`, { amount_cents: cents, reference: number, note }))}>
      <Field label={t("growthConsole.stores.amount")} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} inputClassName="m-tnum" error={ok ? null : t("growthConsole.terms.bad")} />
      <Field label={t("growthConsole.stores.reference")} hint={t("growthConsole.stores.referenceHint")} autoComplete="off" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} inputClassName="m-tnum"
        error={reference && !known ? t("growthConsole.stores.referenceBad") : null} />
      <Notice tone="warning">{t("growthConsole.stores.noteWarning")}</Notice>
    </ConfirmSheet>
  );
}

export function StoreDebts({ data, onChanged, onStale }: PartProps) {
  const t = useT();
  const locale = useLocale();
  const [paying, setPaying] = useState<StoreCreditRow | null>(null);
  const search = useListSearch(data.stores, (s) => [s.store_name]);
  return (
    <Panel title={t("growthConsole.stores.title")} description={t("growthConsole.stores.hint")} {...(data.stores.length > 0 ? { actions: <ListSearch label={t("growthConsole.stores.search")} value={search.query} onChange={search.setQuery} /> } : {})}>
      {data.stores.length === 0 ? <ConsoleEmpty art="food" title={t("growthConsole.stores.none")} /> : (
        <ListFoot search={search}><ul className="-mt-3 divide-y divide-line">
          {search.shown.map((s) => (
            <li key={s.store_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block text-[15px] font-medium break-words text-ink">{s.store_name}</span>
                <span className="block text-sm text-ink-subtle">
                  {s.owed_cents < 0 ? t("growthConsole.stores.ahead") : s.left ? t("growthConsole.stores.left") : s.last_paid_at ? t("growthConsole.stores.last", { date: formatDay(s.last_paid_at, locale, ADMIN_TIME_ZONE) }) : t("growthConsole.stores.never")}
                </span>
              </span>
              <span className="m-tnum text-right text-[17px] font-medium text-ink">{formatCents(s.owed_cents, locale)}</span>
              {s.owed_cents > 0 && data.may_ask ? <Button size="sm" className="min-h-11" onClick={() => setPaying(s)} aria-label={`${t("growthConsole.stores.paid")}: ${s.store_name}`}>{t("growthConsole.stores.paid")}</Button> : null}
            </li>
          ))}
        </ul></ListFoot>
      )}
      {paying ? <PaidOut store={paying} onChanged={onChanged} onStale={onStale} onClose={() => setPaying(null)} /> : null}
    </Panel>
  );
}
