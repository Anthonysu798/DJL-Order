// Opening the checkout page (03 §5.1): read the one-time key from the fragment, strip it from the address bar at
// once, exchange it for the httpOnly cookie, or fall back to GET when the cookie already exists. Usually that is done
// before React runs and the server has drawn the page (features/quick-open): then `first` is here and nothing is loaded.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { stillOpening } from "../page-start/index.ts";
import { checkoutApi } from "./checkoutApi.ts";
import { loadProblem, type LoadProblem } from "./checkoutErrors.ts";
import { readFragmentKey, type ActionKeys } from "./checkoutModel.ts";

export type LoadState =
  | { readonly kind: "loading" }
  | { readonly kind: "problem"; readonly problem: LoadProblem }
  | { readonly kind: "ready"; readonly review: CheckoutReview };

/** Reads `#k=` and our own `?paid=1` return marker, then removes both from the visible URL and history entry. */
function takeFromUrl(): { key: string | null; paid: boolean } {
  const url = new URL(window.location.href);
  const key = readFragmentKey(url.hash);
  const paid = url.searchParams.get("paid") === "1";
  if (url.hash || paid) {
    url.searchParams.delete("paid");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
  }
  return { key, paid };
}

function toProblem(e: unknown): LoadState {
  if (e instanceof ApiFailure) return { kind: "problem", problem: loadProblem(e.code, e.status) };
  return { kind: "problem", problem: "error" };
}

export function useCheckoutLoad(checkoutId: string, keys: ActionKeys, first: CheckoutReview | null, paidReturn: boolean) {
  const [state, setState] = useState<LoadState>(first ? { kind: "ready", review: first } : { kind: "loading" });
  const [returnedFromPayment, setReturned] = useState(paidReturn);
  const linkKey = useRef<string | null>(null);
  const started = useRef(false);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const key = linkKey.current;
    let used: ApiFailure | null = null;
    if (key) {
      try {
        const review = await checkoutApi.open(checkoutId, key, keys.keyFor(`open:${key}`));
        linkKey.current = null; // spent: a retry must not exchange it again
        setState({ kind: "ready", review });
        return;
      } catch (e) {
        // A used key in this same browser still has its cookie: try a plain read before giving up.
        if (!(e instanceof ApiFailure) || e.code !== "CHECKOUT_LINK_USED") { setState(toProblem(e)); return; }
        used = e;
        linkKey.current = null;
      }
    }
    try {
      setState({ kind: "ready", review: await checkoutApi.get(checkoutId) });
    } catch (e) {
      // EC-061: opened on another device. If this browser is signed in as the person, carry on here.
      const review = e instanceof ApiFailure && e.status === 404 ? await checkoutApi.resume(checkoutId).catch(() => null) : null;
      setState(review ? { kind: "ready", review } : toProblem(used ?? e));
    }
  }, [checkoutId, keys]);

  useEffect(() => {
    // Refs survive React's dev double-invoke, so the key is read and exchanged exactly once.
    if (started.current) return;
    started.current = true;
    const { key, paid } = takeFromUrl();
    setReturned(paid);
    if (first) return; // the cookie already opened it; a key still in the address was spent on that
    linkKey.current = key;
    void stillOpening().then(load);
  }, [load, first]);

  const setReview = useCallback((review: CheckoutReview) => setState({ kind: "ready", review }), []);
  const setProblem = useCallback((problem: LoadProblem) => setState({ kind: "problem", problem }), []);
  return { state, reload: load, setReview, setProblem, returnedFromPayment };
}
