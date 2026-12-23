// checkout-card (06 §8) ← create_checkout_link. Store, quoted total, expiry countdown, "Not charged yet", and the
// pay button that opens the link in the user's browser (ui/open-link). The link key lives in the URL fragment (#k=).
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import { useState } from "react";
import { Button, ExternalIcon, Icon, LockIcon, Notice } from "../../controls/index.ts";
import { minutesLeft, useNow } from "../../format/index.ts";
import type { HostBridge } from "../../host/index.ts";
import type { CheckoutLink } from "../../payloads/index.ts";

export function CheckoutCardView({ data, bridge }: { readonly data: CheckoutLink; readonly bridge: HostBridge }) {
  const t = useT();
  const locale = useLocale();
  const now = useNow(15_000);
  const [failed, setFailed] = useState(false);
  const minutes = minutesLeft(data.expires_at, now);
  const expired = minutes === 0;

  async function pay() {
    setFailed(!(await bridge.openLink(data.checkout_url)));
  }

  return (
    <section className="w-root" aria-labelledby="w-checkout-title">
      <header className="w-head">
        <h2 id="w-checkout-title" className="w-title">{data.store_name}</h2>
        <span className="w-status"><Icon icon={LockIcon} size={16} />{t("agent.checkout.notCharged")}</span>
      </header>
      <div className="w-spread">
        <span className="w-meta">{t("agent.quote.total")}</span>
        <span className="w-figure">{formatCents(data.total_cents, locale)}</span>
      </div>
      <p className="w-muted">{t("agent.checkout.instructions")}</p>
      {expired ? (
        <Notice tone="warning">{t("agent.widget.linkExpired")}</Notice>
      ) : (
        <p className="w-meta w-tnum">{t("agent.checkout.expires", { minutes })}</p>
      )}
      {failed && <Notice tone="danger">{t("agent.widget.error")}</Notice>}
      <Button variant="primary" block disabled={expired} onClick={() => void pay()}>
        {t("agent.checkout.pay")} <Icon icon={ExternalIcon} />
      </Button>
    </section>
  );
}
