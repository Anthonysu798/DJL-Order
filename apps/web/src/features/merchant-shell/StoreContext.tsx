// The store the merchant is looking at, read from the API by the /m layout. Commands (busy, pause, resume)
// return the fresh store view, which replaces local state; switching store sets a cookie and re-renders the layout.
"use client";
import type { MeResponse, StoreView } from "@maple/contracts";
import { formatClock, useLocale, type Locale } from "@maple/i18n";
import type { StoreStatus } from "@maple/ui";
import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { STORE_COOKIE } from "./storeCookie.ts";

export interface StoreSummary { readonly id: string; readonly name: string; readonly city: string; readonly timeZone: string }
export type MeStore = MeResponse["stores"][number];

interface StoreState {
  /** Who is signed in: taps kept on a shared tablet belong to the person who made them. */
  readonly userId: string;
  readonly stores: readonly MeStore[];
  readonly store: StoreSummary;
  readonly view: StoreView;
  readonly role: MeStore["role"];
  readonly status: StoreStatus;
  readonly selectStore: (id: string) => void;
  readonly apply: (view: StoreView) => void;
  /** Error code of the last failed store command, shown as a banner until the next attempt. */
  readonly failure: string | null;
  readonly setFailure: (code: string | null) => void;
}

const Ctx = createContext<StoreState | null>(null);

function statusOf(v: StoreView, locale: Locale): StoreStatus {
  const clock = (iso: string | null) => (iso ? formatClock(new Date(iso), locale, v.timezone) : "—");
  if (v.status === "DRAFT") return { kind: "notLive", stage: "setup" };
  if (v.status === "READY_FOR_REVIEW") return { kind: "notLive", stage: "review" };
  if (v.status === "SUSPENDED" || v.status === "RETIRED") return { kind: "notLive", stage: "stopped" };
  if (v.status === "PAUSED") return { kind: "paused", until: v.pause?.until ? clock(v.pause.until) : null };
  if (v.busy.extra_minutes > 0) return { kind: "busy", minutes: v.busy.extra_minutes };
  if (!v.open_now) return { kind: "closed", opensAt: clock(v.next_open_at) };
  return { kind: "open" };
}

export function StoreProvider({ me, initial, children }: { readonly me: MeResponse; readonly initial: StoreView; readonly children: ReactNode }) {
  const locale = useLocale();
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [failure, setFailure] = useState<string | null>(null);
  const value = useMemo<StoreState>(() => ({
    userId: me.user.id,
    stores: me.stores,
    store: { id: view.id, name: view.name, city: view.city, timeZone: view.timezone },
    view,
    role: me.stores.find((s) => s.id === view.id)?.role ?? "STAFF",
    status: statusOf(view, locale),
    selectStore: (id) => {
      document.cookie = `${STORE_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax`;
      router.refresh();
    },
    apply: setView,
    failure, setFailure,
  }), [me.user.id, me.stores, view, locale, router, failure]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore outside StoreProvider");
  return v;
}
