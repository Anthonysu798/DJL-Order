// What /account/payment-methods shows while the cards are asked for: the settings frame with the shapes of the cards.
// Somebody who is signed out for certain gets the sign-in form next, so the settings are not flashed at them first.
"use client";
import { useT } from "@maple/i18n";
import { SettingsFrame } from "../account-settings/index.ts";
import { useCustomer } from "../shop-shell/index.ts";
import { CardsSkeleton } from "./CardsSkeleton.tsx";

export function CardsLoading() {
  const t = useT();
  const customer = useCustomer();
  if (customer === null) return <main id="main" className="main" aria-busy="true"><span role="status" className="cx-sr">{t("common.states.loading")}</span></main>;
  return <SettingsFrame current="payment"><CardsSkeleton /></SettingsFrame>;
}
