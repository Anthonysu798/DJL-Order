// Merchant dashboard frame: navigation, offline banner, ⌘K palette, store context for every /m page.
"use client";
import { useT } from "@maple/i18n";
import { AppShell, Banner, Brand, CommandPalette, daypartOf, type Command, type Daypart } from "@maple/ui";
import { usePathname, useRouter } from "next/navigation";
import type { MeResponse, StoreView } from "@maple/contracts";
import { useMemo, useState, type ReactNode } from "react";
import { MERCHANT_NAV, MERCHANT_SECONDARY } from "./navigation.ts";
import { NextLink } from "./NextLink.tsx";
import { BusyPrompt, BUSY_MINUTES, PAUSE_MINUTES, useStoreActions } from "./StoreControls.tsx";
import { StoreProvider, useStore } from "./StoreContext.tsx";
import { useOnline } from "./useOnline.ts";
import { useStoreClock } from "./useStoreClock.ts";
import { OrdersOffBanner } from "./OrdersOffBanner.tsx";
import { PaletteContext } from "./PaletteContext.ts";

export interface MerchantShellProps { readonly children: ReactNode; readonly newOrders: number; readonly me: MeResponse; readonly store: StoreView; readonly daypart: Daypart }

export function MerchantShell({ children, newOrders, me, store, daypart }: MerchantShellProps) {
  // key: a different store (or a refreshed server read) starts from the server's view, not stale local state.
  return <StoreProvider key={`${store.id}:${store.version}:${store.status}`} me={me} initial={store}><ShellFrame newOrders={newOrders} daypart={daypart}>{children}</ShellFrame></StoreProvider>;
}

function ShellFrame({ children, newOrders, daypart }: { readonly children: ReactNode; readonly newOrders: number; readonly daypart: Daypart }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const online = useOnline();
  const actions = useStoreActions();
  const { view } = useStore();
  const ending = useStoreClock();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const nav = MERCHANT_NAV.map((n) => ({ href: n.href, label: t(n.key), icon: n.icon, primary: n.primary, badge: n.href === "/m/orders" ? newOrders : undefined }));
  const secondary = MERCHANT_SECONDARY.map((n) => ({ href: n.href, label: t(n.key), icon: n.icon }));

  const commands = useMemo<Command[]>(() => [
    ...[...nav, ...secondary].map((n) => ({ id: `go-${n.href}`, label: n.label, group: t("shell.command.groupPages"), icon: n.icon, run: () => router.push(n.href) })),
    { id: "busy", label: t("shell.command.busyFor", { minutes: BUSY_MINUTES }), group: t("shell.command.groupActions"), run: () => void actions.busy(BUSY_MINUTES) },
    { id: "pause", label: t("shell.command.pauseFor", { minutes: PAUSE_MINUTES }), group: t("shell.command.groupActions"), run: () => void actions.pause(PAUSE_MINUTES) },
  ], [nav, secondary, actions, router, t]);

  const brand = <Brand />;
  return (
    <PaletteContext.Provider value={() => setPaletteOpen(true)}>
      <AppShell nav={nav} secondaryNav={secondary} current={pathname} Link={NextLink} brand={brand}
        daypart={ending.nowMs > 0 ? daypartOf(ending.nowMs, view.timezone) : daypart}
        banner={!online ? <Banner tone="offline">{t("common.states.offline")}</Banner>
          : view.orders_off.length > 0 ? <OrdersOffBanner /> : ending.show ? <BusyPrompt nowMs={ending.nowMs} onLetEnd={ending.dismiss} /> : null}>
        {children}
      </AppShell>
      <CommandPalette commands={commands} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </PaletteContext.Provider>
  );
}
