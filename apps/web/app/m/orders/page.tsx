// /m/orders — live order board (specs/08 §4). The first snapshot is read on the server (session cookie forwarded) so
// the board paints with orders; the client then keeps it live (SSE + poll). A failed first read renders the board's
// own loading/error state instead of a page error, because the tablet must keep trying.
import type { BoardResponse } from "@maple/contracts";
import type { Metadata } from "next";
import { getTranslator } from "@maple/i18n/server";
import { currentStore } from "@/features/merchant-context/index.ts";
import { OrderBoard } from "@/features/order-board/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("board.title") };
}

export default async function Page({ searchParams }: { readonly searchParams: Promise<{ stores?: string | string[] }> }) {
  const [{ theme }, ctx, asked] = await Promise.all([readPreferences(), currentStore("/m/orders"), searchParams]);
  if (ctx.kind !== "ready") return null;
  const allStores = asked.stores === "all" && ctx.me.stores.length > 1;
  const query = new URLSearchParams(allStores ? { view: "live" } : { store_id: ctx.store.id, view: "live" });
  const snap = await serverGet<BoardResponse>(`/v1/merchant/orders?${query.toString()}`).catch(() => null);
  return <OrderBoard key={allStores ? "all" : ctx.store.id} allStores={allStores} theme={theme} initial={snap?.ok ? snap.data : null} serverNowMs={Date.now()} />;
}
