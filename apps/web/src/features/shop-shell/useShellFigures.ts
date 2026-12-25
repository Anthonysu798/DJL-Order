// The small numbers in the rail (orders on their way, credit, saved addresses) and the order ticket. They are the
// signed-in person's own data, asked for after the page is up so no page waits for them; a number that could not be
// read is simply not shown. Asked again when the person moves to another page, at most twice a minute.
"use client";
import type { AccountAddresses, AccountOrders, MyCredits } from "@maple/contracts";
import { useEffect, useRef, useState } from "react";
import { apiCall } from "../api/index.ts";
import { liveOrders, type ShellOrder } from "./shellOrders.ts";

export interface ShellFigures {
  /** Orders that are not finished, newest first (from the newest twenty). */
  readonly live: readonly ShellOrder[];
  /** Credit that can be used now, in cents as the server gives it; null when unknown. */
  readonly creditCents: number | null;
  readonly addresses: number | null;
}

const NONE: ShellFigures = { live: [], creditCents: null, addresses: null };
const FRESH_MS = 30_000;

async function readFigures(): Promise<ShellFigures> {
  const [orders, credits, addresses] = await Promise.allSettled([
    apiCall<AccountOrders>("GET", "/v1/me/orders"), apiCall<MyCredits>("GET", "/v1/me/credits"), apiCall<AccountAddresses>("GET", "/v1/me/addresses"),
  ]);
  return {
    live: orders.status === "fulfilled" ? liveOrders(orders.value.orders) : [],
    creditCents: credits.status === "fulfilled" ? credits.value.available_cents : null,
    addresses: addresses.status === "fulfilled" ? addresses.value.addresses.length : null,
  };
}

export function useShellFigures(signedIn: boolean, pathname: string): ShellFigures {
  const [figures, setFigures] = useState(NONE);
  const askedAt = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!signedIn) { askedAt.current = 0; setFigures(NONE); return; }
    if (Date.now() - askedAt.current < FRESH_MS) return;
    askedAt.current = Date.now();
    void readFigures().then((next) => { if (mounted.current) setFigures(next); });
  }, [signedIn, pathname]);
  return figures;
}
