// /help/orders/[id] (07 UX-009): what went wrong with this order, in the customer's words, and the conversation with
// the support team that follows. Opened from the order page, from the account, or from a chat's "Get help" link; the
// same proof as tracking opens it (link token or session).
"use client";
import { useT } from "@maple/i18n";
import { Icon, OfflineIcon } from "@maple/ui";
import type { ReactNode } from "react";
import { useOnline } from "../connectivity/index.ts";
import { LinkInvalid, LoadError, useTracking } from "../order-tracking/index.ts";
import { HelpDesk } from "./HelpDesk.tsx";
import { HelpSkeleton } from "./HelpSkeleton.tsx";
import "./styles/help-chat.css";

/** The link did not open, or the order could not be read: one message and one next step, in the ordinary page column. */
function Plain({ children }: { readonly children: ReactNode }) {
  const t = useT();
  const online = useOnline();
  return (
    <main id="main" className="main hc-plain">
      {!online ? <p className="hc-off" role="status"><Icon icon={OfflineIcon} className="i s" />{t("track.offline")}</p> : null}
      {children}
    </main>
  );
}

export function OrderHelpPage({ orderId }: { readonly orderId: string }) {
  const { state, token, reload, gone } = useTracking(orderId, null);
  if (state.kind === "loading") return <HelpSkeleton />;
  if (state.kind === "invalid") return <Plain><LinkInvalid /></Plain>;
  if (state.kind === "error") return <Plain><LoadError onRetry={reload} /></Plain>;
  return <HelpDesk orderId={orderId} token={token} order={state.order} onGone={gone} />;
}
