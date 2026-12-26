// Who is signed in, for the frame and for any page inside it. A layout that already asked the server passes the answer
// to CustomerShell; a page that wraps itself without one lets the frame ask after it has loaded. Only the name and the
// masked email are held here: enough to show whose account it is, nothing a script could misuse.
"use client";
import type { AccountView } from "@maple/contracts";
import { createContext, use, useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";

export type ShopCustomer = Pick<AccountView, "name" | "email_masked">;
/** `undefined`: not known yet. `null`: nobody is signed in. */
export type CustomerState = ShopCustomer | null | undefined;

const CustomerContext = createContext<CustomerState>(undefined);
export const CustomerProvider = CustomerContext.Provider;

/** The signed-in customer, inside CustomerShell. `undefined` while the frame is still asking. */
export const useCustomer = (): CustomerState => use(CustomerContext);

/** What the server said, or (when it was not asked) what /v1/me says once the page is up. Any failure reads as signed out. */
export function useKnownCustomer(given: CustomerState): CustomerState {
  const [asked, setAsked] = useState<CustomerState>(undefined);
  useEffect(() => {
    if (given !== undefined) return;
    let live = true;
    apiCall<AccountView>("GET", "/v1/me").then((me) => { if (live) setAsked({ name: me.name, email_masked: me.email_masked }); }, () => { if (live) setAsked(null); });
    return () => { live = false; };
  }, [given]);
  return given !== undefined ? given : asked;
}
