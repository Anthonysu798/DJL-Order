// "Order again" on one past order: the server refills the person's cart from today's menu. Nothing changed → straight to
// the cart; otherwise what changed is said here first (06 §5.12). Prices are always today's.
"use client";
import type { WebReorderResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { buttonVariants } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { remember } from "../shop-cart/index.ts";
import { accountApi } from "./accountApi.ts";

type State = { readonly kind: "idle" | "busy" | "failed" } | { readonly kind: "changed"; readonly result: WebReorderResult };

export function useOrderAgain(orderId: string) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "idle" });
  const idem = useRef<string | null>(null);
  const start = async () => {
    if (state.kind === "busy") return;
    setState({ kind: "busy" });
    idem.current ??= crypto.randomUUID();
    try {
      const result = await accountApi.reorder(orderId, idem.current);
      idem.current = null;
      if (result.cart.lines.length > 0) remember(result.cart, null, result.modes);
      if (result.changes.length === 0) { router.push("/cart"); return; }
      setState({ kind: "changed", result });
    } catch {
      setState({ kind: "failed" });
    }
  };
  return { state, start };
}

/** What the tap led to, under the order's own actions. */
export function OrderAgainResult({ state, storeSlug }: { readonly state: State; readonly storeSlug: string }) {
  const t = useT();
  if (state.kind === "idle") return null;
  if (state.kind !== "changed") {
    return <p role={state.kind === "failed" ? "alert" : "status"} className={`text-sm ${state.kind === "failed" ? "text-danger" : "text-ink-muted"}`}>{t(`account.orders.${state.kind === "failed" ? "againFailed" : "againBusy"}`)}</p>;
  }
  const { cart, changes } = state.result;
  const empty = cart.lines.length === 0;
  return (
    <div role="status" className="mt-1 rounded-sm border border-line-strong p-4 text-[15px] text-ink">
      <p className="font-medium">{t(empty ? "account.orders.nothingLeft" : "account.orders.changedTitle")}</p>
      {empty ? null : <ul className="mt-1 text-ink-muted">{changes.map((c, i) => <li key={`${i}-${c.item}`} className="break-words">{t(`account.orders.change.${c.change}`, { item: c.item })}</li>)}</ul>}
      <Link href={empty ? `/s/${storeSlug}` : "/cart"} className={`${buttonVariants({ variant: "secondary", shape: "key" })} mt-3 w-fit`}>{t(empty ? "account.orders.seeMenu" : "shop.bar.view")}</Link>
    </div>
  );
}
