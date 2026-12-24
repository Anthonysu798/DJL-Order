// The foot of the cart: always one next step. The open payment link, else the saved card (its button or how that
// payment went), else "Checkout · {total}", else "Get total".
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useState } from "react";
import { Button, ExternalIcon, Icon, LinkToCopy } from "../../controls/index.ts";
import type { HostBridge } from "../../host/index.ts";
import { PayPanel, type PayStep } from "../../pay/index.ts";
import type { CartWidgetState, QuoteStatus } from "./cartState.ts";
import type { useCartActions } from "./useCartActions.ts";

interface CartFootProps {
  readonly state: CartWidgetState;
  readonly status: QuoteStatus;
  /** The saved card may pay for the total on show. */
  readonly canPay: boolean;
  readonly step: Exclude<PayStep, { kind: "placed" }> | null;
  readonly actions: ReturnType<typeof useCartActions>;
  readonly bridge: HostBridge;
  readonly editable: boolean;
  readonly onPay: () => void;
}

const PANEL_BUSY = { checkout: "link", quote: "total", update: "other" } as const;

export function CartFoot({ state, status, canPay, step, actions, bridge, editable, onPay }: CartFootProps) {
  const t = useT();
  const locale = useLocale();
  const { quote, busy } = state;
  const [termsBlocked, setTermsBlocked] = useState(false);
  if (state.checkoutUrl) {
    return (
      <div className="w-group-gap">
        <p className="w-small">{t("agent.checkout.notCharged")}</p>
        {state.error?.code === "OPEN_LINK_FAILED" ? <LinkToCopy url={state.checkoutUrl} /> : (
          <Button variant="primary" block onClick={() => void actions.reopen()}>
            {t("agent.checkout.pay")}<Icon icon={ExternalIcon} />
          </Button>
        )}
        <Button block onClick={() => void bridge.sendMessage(t("agent.widget.paidMessage"))}>{t("agent.widget.paid")}</Button>
      </div>
    );
  }
  if (quote?.offer && (canPay || step)) {
    const { offer } = quote;
    return (
      <>
        <PayPanel
          offer={offer} step={step} busy={busy && PANEL_BUSY[busy]} onPay={onPay} onLink={() => void actions.checkout()}
          onTotal={() => void actions.getTotal()} onAsk={(message) => void actions.say(message)}
          onTerms={() => void bridge.openLink(offer.terms_url).then((opened) => setTermsBlocked(!opened))}
        />
        {termsBlocked && <LinkToCopy url={offer.terms_url} />}
      </>
    );
  }
  if (quote && status === "fresh") {
    return (
      <Button variant="primary" block busy={busy === "checkout"} disabled={busy !== null} onClick={() => void actions.checkout()}>
        {t("agent.widget.checkout", { total: formatCents(quote.quote.total_cents, locale) })}
      </Button>
    );
  }
  return (
    <Button variant="primary" block busy={busy === "quote"} disabled={!editable || !state.cart?.lines.length} onClick={() => void actions.getTotal()}>
      {t("agent.widget.getTotal")}
    </Button>
  );
}
