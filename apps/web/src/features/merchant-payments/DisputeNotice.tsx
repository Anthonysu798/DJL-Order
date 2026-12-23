// 04 §8: on Today, that a bank is waiting for the restaurant's answer, with the nearest last day. Managers and owners
// only; a failed read shows nothing because the email already carried the same facts.
"use client";
import type { StoreDisputes } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { Banner, buttonVariants } from "@maple/ui";
import Link from "next/link";
import { useStore } from "../merchant-shell/index.ts";
import { useRead } from "./useRead.ts";

export function DisputeNotice() {
  const { store, role } = useStore();
  return role === "STAFF" ? null : <Waiting key={store.id} storeId={store.id} timeZone={store.timeZone} />;
}

function Waiting({ storeId, timeZone }: { readonly storeId: string; readonly timeZone: string }) {
  const t = useT();
  const locale = useLocale();
  const { state } = useRead<StoreDisputes>(`/v1/merchant/stores/${storeId}/disputes`);
  const waiting = state.kind === "ready" ? state.data.disputes.filter((d) => d.status === "NEEDS_RESPONSE") : [];
  if (waiting.length === 0) return null;
  const [first] = waiting.flatMap((d) => (d.respond_by ? [d.respond_by] : [])).sort();
  const count = waiting.length;
  return (
    <Banner tone="warning" action={<Link href="/m/finance" className={buttonVariants({ variant: "secondary" })}>{t("payments.finance.disputed.notice.open")}</Link>}>
      {first ? t("payments.finance.disputed.notice.dated", { count, date: formatDay(first, locale, timeZone) }) : t("payments.finance.disputed.notice.undated", { count })}
    </Banner>
  );
}
