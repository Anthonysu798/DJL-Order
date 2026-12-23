// Merchant area frame. Reads who is signed in and the chosen store from the API (session cookie forwarded);
// no session → sign-in. Tenancy is enforced by the API + RLS, never here.
import type { BoardResponse } from "@maple/contracts";
import { daypartOf } from "@maple/ui/daypart";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { currentStore } from "@/features/merchant-context/index.ts";
import { MerchantShell } from "@/features/merchant-shell/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

/** Installed on a tablet, the restaurant app opens on Today, not on the customer home page (08 §1). */
export const metadata: Metadata = { manifest: "/m/manifest.webmanifest" };

/** Orders waiting for acceptance, for the Orders nav badge. A failed read shows no badge rather than failing the page. */
async function waitingOrders(storeId: string): Promise<number> {
  const query = new URLSearchParams({ store_id: storeId, view: "live" });
  const snap = await serverGet<BoardResponse>(`/v1/merchant/orders?${query.toString()}`).catch(() => null);
  return snap?.ok ? snap.data.orders.filter((o) => o.status === "PLACED").length : 0;
}

export default async function MerchantLayout({ children }: { children: ReactNode }) {
  const ctx = await currentStore();
  // No store yet → self-serve setup (08 §3). Opt-in only: nothing is created until the owner fills step 2.
  if (ctx.kind === "no-stores") redirect("/onboarding");
  // The badge is read per navigation; the board itself stays live over SSE (08 §4.6).
  return <MerchantShell me={ctx.me} store={ctx.store} newOrders={await waitingOrders(ctx.store.id)} daypart={daypartOf(Date.now(), ctx.store.timezone)}>{children}</MerchantShell>;
}
