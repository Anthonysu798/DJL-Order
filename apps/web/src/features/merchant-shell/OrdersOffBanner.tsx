// The store looks open but gets no orders (specs/08 §5, EC-242, EC-245): why, and the way to the licence form. On every page
// of the dashboard, because nothing else would tell them.
"use client";
import { useT } from "@maple/i18n";
import { Banner } from "@maple/ui";
import Link from "next/link";
import { useStore } from "./StoreContext.tsx";

export function OrdersOffBanner() {
  const t = useT();
  const { view, role } = useStore();
  if (view.orders_off.length === 0) return null;
  const licence = view.orders_off.includes("FOOD_PERMIT");
  return (
    <Banner tone="danger" {...(licence && role === "OWNER" ? { action: <Link href="/m/settings#licence" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{t("safety.off.send")}</Link> } : {})}>
      <span className="font-medium">{t("safety.off.title", { store: view.name })}</span>{" "}
      {view.orders_off.map((r) => t(`safety.off.${r}`)).join(" ")}{licence && role !== "OWNER" ? ` ${t("safety.permit.ownerOnly")}` : ""}
    </Banner>
  );
}
