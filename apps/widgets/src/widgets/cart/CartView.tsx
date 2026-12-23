// cart (06 §8) ← create_cart, update_cart, get_cart, reorder, quote_order. One primary action at a time:
// "Get total" until a fresh quote exists, then "Checkout · {quote total}", then "Pay securely" to reopen the link.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useReducer } from "react";
import { Button, EmptyState, ErrorState, ExternalIcon, Icon, Notice } from "../../controls/index.ts";
import { useNow } from "../../format/index.ts";
import type { HostBridge, ToolOutcome } from "../../host/index.ts";
import { CartLines } from "./CartLines.tsx";
import { canEdit, cartReducer, initialCartState, quoteStatus, type CartWidgetState } from "./cartState.ts";
import { QuoteBlock } from "./QuoteBlock.tsx";
import { useCartActions } from "./useCartActions.ts";
import { errorText } from "../../host/index.ts";

function Notes({ state }: { readonly state: CartWidgetState }) {
  const t = useT();
  return (
    <>
      {state.cart?.menu_changed_since_added && <Notice tone="warning">{t("agent.widget.menuChanged")}</Notice>}
      {state.changes.length > 0 && (
        <Notice tone="warning">
          <ul>{state.changes.map((c, i) => <li key={`${c.item}-${i}`}>{c.item} · {t(`agent.widget.change.${c.change}`)}</li>)}</ul>
        </Notice>
      )}
    </>
  );
}

export function CartView({ outcome, bridge }: { readonly outcome: ToolOutcome; readonly bridge: HostBridge }) {
  const t = useT();
  const locale = useLocale();
  const now = useNow(15_000);
  const [state, dispatch] = useReducer(cartReducer, outcome, initialCartState);
  const actions = useCartActions(bridge, state, dispatch, locale);
  const { cart, quote } = state;
  if (!cart) return <ErrorState />;

  const status = quoteStatus(state, now);
  const editable = canEdit(state);
  const hasLines = cart.lines.length > 0;
  return (
    <section className="w-root" aria-labelledby="w-cart-title">
      <header className="w-head">
        <h2 id="w-cart-title" className="w-title">{cart.store_name}</h2>
        <span className="w-small">{t("agent.widget.items", { count: cart.item_count })}</span>
      </header>
      <Notes state={state} />
      {hasLines ? (
        <CartLines lines={cart.lines} editable={editable} onQuantity={(l, n) => void actions.setQuantity(l, n)} onRemove={(l) => void actions.remove(l)} />
      ) : (
        <EmptyState>{t("agent.widget.empty")}</EmptyState>
      )}
      {quote && status !== "none" ? (
        <QuoteBlock quote={quote.quote} stale={status === "stale"} delivery={cart.fulfillment === "DELIVERY"} />
      ) : (
        hasLines && (
          <dl className="w-totals">
            <dt>{t("agent.widget.subtotal")}</dt>
            <dd>{formatCents(cart.subtotal_cents, locale)}</dd>
          </dl>
        )
      )}
      {state.error && <Notice tone="danger">{errorText(t, state.error)}</Notice>}
      {state.checkoutUrl ? (
        <div className="w-group-gap">
          <p className="w-small">{t("agent.checkout.notCharged")}</p>
          <Button variant="primary" block onClick={() => void actions.reopen()}>
            {t("agent.checkout.pay")}<Icon icon={ExternalIcon} />
          </Button>
          <Button block onClick={() => void bridge.sendMessage(t("agent.widget.paidMessage"))}>{t("agent.widget.paid")}</Button>
        </div>
      ) : status === "fresh" && quote ? (
        <Button variant="primary" block busy={state.busy === "checkout"} disabled={state.busy !== null} onClick={() => void actions.checkout()}>
          {t("agent.widget.checkout", { total: formatCents(quote.quote.total_cents, locale) })}
        </Button>
      ) : (
        <Button variant="primary" block busy={state.busy === "quote"} disabled={!hasLines || !editable} onClick={() => void actions.getTotal()}>
          {t("agent.widget.getTotal")}
        </Button>
      )}
    </section>
  );
}
