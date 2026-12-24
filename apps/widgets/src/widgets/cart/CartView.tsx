// cart (06 §8) ← create_cart, update_cart, get_cart, reorder, quote_order. One primary action at a time:
// "Get total" until a fresh quote exists, then "Pay {total} with {card}" when the server offers a saved card, else
// "Checkout · {quote total}", then "Pay securely" to reopen the link. An order paid here takes the card's place.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useReducer } from "react";
import { EmptyState, ErrorState, Notice } from "../../controls/index.ts";
import { useNow } from "../../format/index.ts";
import { errorText, type HostBridge, type ToolOutcome } from "../../host/index.ts";
import { useSavedPay } from "../../pay/index.ts";
import { CartFoot } from "./CartFoot.tsx";
import { CartLines } from "./CartLines.tsx";
import { canEdit, cartReducer, initialCartState, quoteStatus, savedCardCanPay, type CartWidgetState } from "./cartState.ts";
import { PlacedOrder } from "./PlacedOrder.tsx";
import { QuoteBlock } from "./QuoteBlock.tsx";
import { useCartActions } from "./useCartActions.ts";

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

export function CartView({ outcome, bridge, timeZone }: { readonly outcome: ToolOutcome; readonly bridge: HostBridge; readonly timeZone?: string | undefined }) {
  const t = useT();
  const locale = useLocale();
  const now = useNow(15_000);
  const [state, dispatch] = useReducer(cartReducer, outcome, initialCartState);
  const actions = useCartActions(bridge, state, dispatch, locale);
  const { cart, quote } = state;
  const { step, pay } = useSavedPay(bridge, cart?.cart_id ?? null, quote?.quote ?? null, quote?.offer ?? null);
  if (!cart) return <ErrorState />;
  if (step?.kind === "placed") return <PlacedOrder placed={step} storeName={cart.store_name} bridge={bridge} timeZone={timeZone} />;

  async function payNow() {
    if ((await pay())?.kind === "refused") await actions.reread();
  }
  const status = quoteStatus(state, now);
  const editable = canEdit(state) && (step === null || step.kind === "refused"); // a payment is about this very cart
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
      {hasLines && (
        <label className="w-option">
          <input type="checkbox" checked={cart.cutlery} disabled={!editable} onChange={(e) => void actions.setCutlery(e.currentTarget.checked)} />
          <span className="w-option__name">{t("agent.widget.cutlery")}</span>
        </label>
      )}
      {quote && status !== "none" ? (
        <QuoteBlock quote={quote.quote} stale={status === "stale" && step === null} delivery={cart.fulfillment === "DELIVERY"} />
      ) : (
        hasLines && (
          <dl className="w-totals">
            <dt>{t("agent.widget.subtotal")}</dt>
            <dd>{formatCents(cart.subtotal_cents, locale)}</dd>
          </dl>
        )
      )}
      {state.error && state.error.code !== "OPEN_LINK_FAILED" && step?.kind !== "sending" && <Notice tone="danger">{errorText(t, state.error)}</Notice>}
      <CartFoot
        state={state} status={status} canPay={savedCardCanPay(state, now)} step={step} actions={actions} bridge={bridge} editable={editable}
        onPay={() => void payNow()}
      />
    </section>
  );
}
