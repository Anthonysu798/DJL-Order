// Dev/test only (PAYMENTS_ADAPTER=mock): a clearly labelled test card that tells the mock processor to authorize or
// decline. No card fields, no real money.
"use client";
import type { PayCheckoutResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button, Panel } from "@maple/ui";
import { useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { checkoutApi } from "./checkoutApi.ts";
import type { ActionKeys } from "./checkoutModel.ts";

interface Props {
  readonly pay: PayCheckoutResponse;
  readonly keys: ActionKeys;
  readonly onAuthorized: () => void;
  readonly onDeclined: (text: string) => void;
}

export function MockPayment({ pay, keys, onAuthorized, onDeclined }: Props) {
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
    <Panel title={t("checkout.mock.title")} description={t("checkout.mock.body")}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="primary" size="lg" className="flex-1" busy={busy === "authorize"} disabled={busy !== null} onClick={() => void send("authorize")}>
          {t("checkout.mock.approve")}
        </Button>
        <Button variant="secondary" size="lg" className="flex-1" busy={busy === "decline"} disabled={busy !== null} onClick={() => void send("decline")}>
          {t("checkout.mock.decline")}
        </Button>
      </div>
    </Panel>
  );
}
