// The checkout's stages: review → card (Stripe or the mock test card) → confirming. Totals shown are always the
// server's quote; a pay response whose total differs is refused and the review re-read (UX-006-2).
"use client";
import type { CheckoutAddressBody, CheckoutContactBody, CheckoutReview, PayCheckoutResponse, QuoteDiff } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { useCallback, useState } from "react";
import { checkoutApi } from "./checkoutApi.ts";
import { endedProblem, type LoadProblem } from "./checkoutErrors.ts";
import type { ActionKeys } from "./checkoutModel.ts";
import { useActionRunner, type Notice } from "./useActionRunner.ts";

export type Stage =
  | { readonly kind: "review" }
  | { readonly kind: "card"; readonly pay: PayCheckoutResponse }
  /** `sure`: the bank said yes. Otherwise we are asking whether the payment went through. */
  | { readonly kind: "confirming"; readonly sure: boolean }
  | { readonly kind: "edited" };

export type TipPercent = 0 | 10 | 15 | 18 | 20;

interface Options {
  readonly review: CheckoutReview;
  readonly keys: ActionKeys;
  readonly resume: "authorized" | "uncertain" | null;
  readonly setReview: (r: CheckoutReview) => void;
  readonly onProblem: (p: LoadProblem) => void;
}

function useDiffNotice() {
  const t = useT();
  const locale = useLocale();
  return useCallback((diff: QuoteDiff): Notice => {
    const vars = { before: formatCents(diff.total_before_cents, locale), after: formatCents(diff.total_after_cents, locale) };
    if (!diff.changed || diff.total_before_cents === diff.total_after_cents) return { tone: "info", text: t("checkout.expiry.same") };
    return diff.increased ? { tone: "warning", text: t("checkout.expiry.increased", vars) } : { tone: "info", text: t("checkout.expiry.decreased", vars) };
  }, [t, locale]);
}

export function usePayFlow({ review, keys, resume, setReview, onProblem }: Options) {
  const t = useT();
  const id = review.checkout_id;
  const quoteId = review.quote.quote_id;
  const [stage, setStage] = useState<Stage>(resume ? { kind: "confirming", sure: resume === "authorized" } : { kind: "review" });
  const [quoteExpired, setQuoteExpired] = useState(false);
  const [notSelling, setNotSelling] = useState(false);
  const [tip, setTip] = useState<TipPercent | null>(review.quote.tip_cents === 0 ? 0 : null);
  const onQuoteExpired = useCallback(() => { setQuoteExpired(true); setStage({ kind: "review" }); }, []);
  const onNotSelling = useCallback(() => { setNotSelling(true); setStage({ kind: "review" }); }, []);
  const { busy, notice, setNotice, run } = useActionRunner({ keys, storeName: review.store.name, onProblem, onQuoteExpired, onNotSelling });
  const diffNotice = useDiffNotice();

  const pay = () => run("pay", `pay:${quoteId}`, async (key) => {
    const r = await checkoutApi.pay(id, key);
    if (r.total_cents !== review.quote.total_cents) {
      setReview(await checkoutApi.get(id));
      setNotice({ tone: "danger", text: t("checkout.pay.mismatch") });
      return;
    }
    setStage({ kind: "card", pay: r });
  });

  const refresh = () => run("refresh", `refresh:${quoteId}`, async (key) => {
    const r = await checkoutApi.refresh(id, key);
    setReview(r.review);
    setQuoteExpired(false);
    setStage({ kind: "review" });
    setNotice(diffNotice(r.diff));
  });

  const chooseTip = (percent: TipPercent) => run("tip", `tip:${quoteId}:${percent}`, async (key) => {
    const r = await checkoutApi.tip(id, { percent }, key);
    setReview(r.review);
    setTip(percent);
  });

  // S7: no new price, so it also works while the card form is open, and that form stays.
  const setCutlery = (on: boolean) => run("cutlery", `cutlery:${crypto.randomUUID()}`, async (key) => {
    setReview(await checkoutApi.cutlery(id, on, key));
  });

  const saveContact = (body: CheckoutContactBody, done: () => void) => run("contact", `contact:${JSON.stringify(body)}`, async (key) => {
    setReview(await checkoutApi.contact(id, body, key));
    done();
  });

  // 03 §5.2 step 3: the address re-prices the order (FINAL quote); say so only when the total moved.
  const saveAddress = (body: CheckoutAddressBody, done: () => void) => run("address", `address:${JSON.stringify(body)}`, async (key) => {
    const r = await checkoutApi.address(id, body, key);
    setReview(r.review);
    setQuoteExpired(false);
    if (r.diff.total_before_cents !== r.diff.total_after_cents) setNotice(diffNotice(r.diff));
    done();
  });

  const editOrder = () => run("abandon", "abandon", async (key) => {
    await checkoutApi.abandon(id, key);
    setStage({ kind: "edited" });
  });

  return {
    stage, busy, notice, setNotice, quoteExpired, notSelling, tip,
    pay, refresh, chooseTip, setCutlery, saveContact, saveAddress, editOrder,
    authorized: () => { setNotice(null); setStage({ kind: "confirming", sure: true }); },
    uncertain: () => { setNotice(null); setStage({ kind: "confirming", sure: false }); },
    unpaid: (r: CheckoutReview) => {
      const ended = endedProblem(r);
      if (ended) { onProblem(ended); return; } // EC-243
      setReview(r); setStage({ kind: "review" }); setNotice({ tone: "danger", text: t("checkout.card.failed") });
    },
    declined: (text: string) => setNotice({ tone: "danger", text }),
  };
}
