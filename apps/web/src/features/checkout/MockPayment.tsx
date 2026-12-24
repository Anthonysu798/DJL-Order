// Dev/test only (PAYMENTS_ADAPTER=mock): a clearly labelled test card that tells the mock processor to authorize or
// decline. No card fields, no real money.
"use client";
import type { PayCheckoutResponse } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Button } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { ApiFailure } from "../api/index.ts";
import { checkoutApi } from "./checkoutApi.ts";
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
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-[15px] font-medium text-ink">{t("checkout.mock.title")}</h3>
        <p className="mt-1 max-w-[60ch] text-sm text-ink-subtle">{t("checkout.mock.body")}</p>
      </div>
      {total}
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" size="lg" shape="key" className="flex-auto" busy={busy === "authorize"} disabled={busy !== null} onClick={() => void send("authorize")}>
          {t("checkout.mock.approve")}
        </Button>
        <Button variant="secondary" size="lg" shape="key" className="flex-auto" busy={busy === "decline"} disabled={busy !== null} onClick={() => void send("decline")}>
          {t("checkout.mock.decline")}
        </Button>
      </div>
    </div>
  );
}
