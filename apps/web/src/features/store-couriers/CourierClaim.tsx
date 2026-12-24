// After a courier's mistake: the restaurant pays this courier company itself, so it is the one that claims (04 §7.1).
"use client";
import type { OrderRefunds } from "@maple/contracts";
import { useT } from "@maple/i18n";

export function CourierClaim({ claim }: { readonly claim: OrderRefunds["courier_claim"] }) {
  const t = useT();
  if (!claim) return null;
  return <p className="text-[15px] break-words text-ink-muted">{t("couriers.claim", { company: t(`couriers.company.${claim.provider}`), number: claim.delivery_number })}</p>;
}
