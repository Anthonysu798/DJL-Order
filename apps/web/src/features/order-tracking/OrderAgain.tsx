// "Order again" on the order page, for a signed-in customer: the server refills their cart from today's menu. Nothing
// changed → straight to the cart; otherwise what changed is said here first (06 §5.12). Prices are always today's.
// The key is kept until the server answers, so a second tap or a retry finds the same cart instead of filling another.
"use client";
import type { WebReorderResult } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Icon, RepeatIcon } from "@maple/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { remember } from "../shop-cart/index.ts";
import { trackingApi } from "./trackingApi.ts";

type State = { readonly kind: "idle" | "busy" | "failed" | "notYours" } | { readonly kind: "changed"; readonly result: WebReorderResult };

function useOrderAgain(orderId: string) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "idle" });
  const idem = useRef<string | null>(null);
  const start = async () => {
    if (state.kind === "busy") return;
    setState({ kind: "busy" });
    idem.current ??= crypto.randomUUID();
    try {
      const result = await trackingApi.reorder(orderId, idem.current);
      idem.current = null;
      if (result.cart.lines.length > 0) remember(result.cart, null, result.modes);
      if (result.changes.length === 0) { router.push("/cart"); return; }
      setState({ kind: "changed", result });
    } catch (e) {
      // A tracking link can be opened by somebody else who is signed in: only the account that ordered can order again.
      setState({ kind: e instanceof ApiFailure && e.status === 404 ? "notYours" : "failed" });
    }
  };
  return { state, start };
}

function Changed({ result }: { readonly result: WebReorderResult }) {
  const t = useT();
  const empty = result.cart.lines.length === 0;
  return (
    <div role="status" className="side-chg">
      <p>{t(empty ? "tracking.again.nothingLeft" : "tracking.again.changed")}</p>
      {empty ? null : <ul>{result.changes.map((c, i) => <li key={`${i}-${c.item}`}>{t(`tracking.again.change.${c.change}`, { item: c.item })}</li>)}</ul>}
      <Link href={empty ? `/s/${result.cart.store.slug}` : "/cart"} className="btn w wb-sm press">{t(empty ? "tracking.again.seeMenu" : "tracking.again.viewCart")}</Link>
    </div>
  );
}

export function OrderAgain({ orderId }: { readonly orderId: string }) {
  const t = useT();
  const { state, start } = useOrderAgain(orderId);
  const busy = state.kind === "busy";
  if (state.kind === "notYours") return null;
  return (
    <>
      <button type="button" className="btn k d lg press wb-wide side-again" aria-disabled={busy || undefined} onClick={() => void start()}>
        {busy ? <span className="wb-spin" aria-hidden /> : <Icon icon={RepeatIcon} className="i" />}{t(busy ? "tracking.again.busy" : "tracking.again.start")}
      </button>
      {state.kind === "failed" ? <p role="alert" className="err">{t("tracking.again.failed")}</p> : null}
      {state.kind === "changed" ? <Changed result={state.result} /> : null}
    </>
  );
}
