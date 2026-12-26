// The frame around every customer page (the approved redesign): side rail, top bar, the page, a foot with the site
// links, and four tabs on a phone. The page renders its own <main id="main" className="main">; the skip link points
// there. Everything shown is real: the cart is this browser's saved cart, the account is the signed-in person, and the
// numbers in the rail are asked for after the page is up.
"use client";
import { useT } from "@maple/i18n";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { PageFoot, PhoneTabs } from "./PageFoot.tsx";
import { partOf, slimBar, tabOf, tabsShown } from "./shellNav.ts";
import { refreshShopPlace } from "./shopChoice.ts";
import { CustomerProvider, useKnownCustomer, type ShopCustomer } from "./shopCustomer.tsx";
import { SideRail } from "./SideRail.tsx";
import { TopBar } from "./TopBar.tsx";
import { useShellFigures } from "./useShellFigures.ts";

export interface CustomerShellProps {
  readonly children: ReactNode;
  /** Who is signed in, when the server already knows: `null` for nobody. Left out, the frame asks once it has loaded. */
  readonly customer?: ShopCustomer | null;
  /** "" or the language this address starts with ("/fr"); the links at the foot keep it. */
  readonly base?: string;
}

export function CustomerShell({ children, customer: given, base = "" }: CustomerShellProps) {
  const t = useT();
  const pathname = usePathname();
  const customer = useKnownCustomer(given);
  const figures = useShellFigures(Boolean(customer), pathname);
  const [mini, setMini] = useState(false);
  // Another page may have saved an area on its own; the bar shows what is saved now.
  useEffect(() => { refreshShopPlace(); }, [pathname]);
  const part = partOf(pathname);
  const accountLabel = customer?.name ? t("frame.account.named", { name: customer.name }) : t("frame.account.yours");
  return (
    <CustomerProvider value={customer}>
      <div className="cx cx-app m-plain">
        <a className="skip" href="#main">{t("shop.shell.skip")}</a>
        <div className="shell">
          <SideRail part={part} customer={customer} figures={figures} mini={mini} onToggle={() => setMini((v) => !v)} ticket={part !== "orders"} />
          <div className="col">
            <TopBar slim={slimBar(pathname)} accountLabel={accountLabel} />
            {children}
            <PageFoot base={base} signedIn={Boolean(customer)} />
          </div>
        </div>
        {tabsShown(pathname) ? <PhoneTabs current={tabOf(part)} /> : null}
      </div>
    </CustomerProvider>
  );
}
