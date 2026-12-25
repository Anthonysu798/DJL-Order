// Dev/test only (PAYMENTS_ADAPTER=mock): a clearly labelled test card that tells the mock processor to authorize or
// decline. No card fields, no real money.
"use client";
import type { PayCheckoutResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useState, type ReactNode } from "react";
import { ApiFailure } from "../api/index.ts";
import { checkoutApi } from "./checkoutApi.ts";
import { CoButton } from "./CheckoutControls.tsx";
import type { ActionKeys } from "./checkoutModel.ts";

interface Props {
  readonly pay: PayCheckoutResponse;
  readonly keys: ActionKeys;
  readonly total: ReactNode;
  readonly onAuthorized: () => void;
  readonly onDeclined: (text: string) => void;
}

export function MockPayment({ pay, keys, total, onAuthorized, onDeclined }: Props) {
  const t = useT();
  const [busy, setBusy] = useState<"authorize" | "decline" | null>(null);
  const send = async (outcome: "authorize" | "decline") => {
    const action = `mock:${outcome}:${pay.client_secret}`;
    setBusy(outcome);
    try {
      await checkoutApi.mockConfirm({ client_secret: pay.client_secret, outcome }, keys.keyFor(action));
      keys.settle(action);
      if (outcome === "authorize") onAuthorized();
      else onDeclined(t("checkout.mock.declined"));
    } catch (e) {
      onDeclined(t(e instanceof ApiFailure && e.code === "OFFLINE" ? "checkout.offline" : "checkout.errors.generic"));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="co-mock">
      <h3>{t("checkout.mock.title")}</h3>
      <p className="m">{t("checkout.mock.body")}</p>
      {total}
      <div className="co-acts">
        <CoButton className="lg" busy={busy === "authorize"} disabled={busy !== null} onClick={() => void send("authorize")}>{t("checkout.mock.approve")}</CoButton>
        <CoButton look="plate" className="lg" busy={busy === "decline"} disabled={busy !== null} onClick={() => void send("decline")}>{t("checkout.mock.decline")}</CoButton>
      </div>
    </div>
  );
}
