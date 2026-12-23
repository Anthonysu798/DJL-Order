// Server-only: who is signed in and which store they're working on. Cached per request so the layout and the
// page share one /me + one store read. Tenancy is enforced by the API (RLS); this only picks among visible stores.
import type { MeResponse, StoreView } from "@maple/contracts";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { STORE_COOKIE } from "../merchant-shell/index.ts";
import { serverGet } from "../server-api/index.ts";

export type MerchantContext =
  | { readonly kind: "ready"; readonly me: MeResponse; readonly store: StoreView; readonly role: MeResponse["stores"][number]["role"] }
  | { readonly kind: "no-stores"; readonly me: MeResponse };

export const currentStore = cache(async (next = "/m"): Promise<MerchantContext> => {
  const me = await serverGet<MeResponse>("/v1/merchant/me");
  if (!me.ok) {
    if (me.status === 401) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
    throw new Error(`merchant/me failed: ${me.code}`);
  }
  const first = me.data.stores[0];
  if (!first) return { kind: "no-stores", me: me.data };
  const chosen = (await cookies()).get(STORE_COOKIE)?.value;
  const pick = me.data.stores.find((s) => s.id === chosen) ?? first;
  const store = await serverGet<StoreView>(`/v1/merchant/stores/${pick.id}`);
  if (!store.ok) throw new Error(`store read failed: ${store.code}`);
  return { kind: "ready", me: me.data, store: store.data, role: pick.role };
});
