// checkout-card (06 §8) ← create_checkout_link. The quoted total, "Not charged yet", and the pay button that opens the
// link in the user's browser (ui/open-link). The link key lives in the URL fragment (#k=). Once the page is open, one
// more button brings the user back into the conversation: "I've paid" asks the assistant for the order.
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useState } from "react";
import { Button, ExternalIcon, Icon, LinkToCopy, LockIcon, Notice } from "../../controls/index.ts";
import { minutesLeft, useNow } from "../../format/index.ts";
import type { HostBridge } from "../../host/index.ts";
import type { CheckoutLink } from "../../payloads/index.ts";

export function CheckoutCardView({ data, bridge }: { readonly data: CheckoutLink; readonly bridge: HostBridge }) {
  const t = useT();
  const locale = useLocale();
  const now = useNow(15_000);
  const [page, setPage] = useState<"opened" | "blocked" | null>(null);
  const [failed, setFailed] = useState(false);
  const minutes = minutesLeft(data.expires_at, now);
  const expired = minutes === 0;

  async function pay() {
    setPage(await bridge.openLink(data.checkout_url) ? "opened" : "blocked");
  }
  const say = async (text: string) => setFailed(!(await bridge.sendMessage(text)));

  return (
    <section className="w-root" aria-labelledby="w-checkout-title">
      <header className="w-head">
        <h2 id="w-checkout-title" className="w-title">{data.store_name}</h2>
        <span className="w-small w-with-icon"><Icon icon={LockIcon} size={16} />{t("agent.checkout.notCharged")}</span>
      </header>
      <div className="w-stack">
        <span className="w-small">{t("agent.quote.total")}</span>
        <span className="w-figure">{formatCents(data.total_cents, locale)}</span>
      </div>
      {expired && <Notice tone="warning">{t("agent.widget.linkRanOut")}</Notice>}
      {failed && <Notice tone="danger">{t("agent.widget.error")}</Notice>}
      {expired
        ? <Button variant="primary" block onClick={() => void say(t("agent.widget.newLinkMessage"))}>{t("agent.widget.newLink")}</Button>
        : page === "blocked" ? <LinkToCopy url={data.checkout_url} />
        : <Button variant="primary" block onClick={() => void pay()}>{t("agent.checkout.pay")}<Icon icon={ExternalIcon} /></Button>}
      {page && !expired && <Button block onClick={() => void say(t("agent.widget.paidMessage"))}>{t("agent.widget.paid")}</Button>}
      {!expired && <p className="w-small">{t("agent.checkout.instructions")} {t("agent.checkout.expires", { minutes })}</p>}
    </section>
  );
}
