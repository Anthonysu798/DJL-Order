// EC-042: a change to DJL Order's fee that this restaurant was told about, until it starts. Managers and owners only; a failed
// read shows nothing because the email already carried the same facts.
"use client";
import type { StoreFeeNotice } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { Banner } from "@maple/ui";
import { useEffect, useState } from "react";
import { useStore } from "../merchant-shell/index.ts";
import { paymentsApi } from "./paymentsApi.ts";

export function FeeNotice() {
  const t = useT();
  const locale = useLocale();
  const { store, role } = useStore();
  const [change, setChange] = useState<StoreFeeNotice["change"]>(null);
  useEffect(() => {
    let mine = true;
    setChange(null);
    if (role !== "STAFF") paymentsApi.feeNotice(store.id).then((r) => { if (mine) setChange(r.change); }, () => undefined);
    return () => { mine = false; };
  }, [store.id, role]);
  if (!change) return null;
  return <Banner>{t(`payments.feeChange.${change.payer}`, { date: formatDay(change.effective_from, locale, store.timeZone), amount: formatCents(change.amount_cents, locale) })}</Banner>;
}
