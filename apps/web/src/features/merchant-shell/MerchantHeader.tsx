// Every /m page header: title + store scope, live status, store controls, preferences. Search is in the sidebar; a phone has none, so it gets a button here.
"use client";
import { useT } from "@maple/i18n";
import { ConnectionDot, Icon, SearchIcon, StoreStatusPill, TopBar } from "@maple/ui";
import type { ReactNode } from "react";
import { useOpenPalette } from "./PaletteContext.ts";
import { PreferencesMenu } from "./PreferencesMenu.tsx";
import { StoreControls } from "./StoreControls.tsx";
import { useStore } from "./StoreContext.tsx";
import { StoreScope } from "./StoreScope.tsx";
import { useOnline } from "./useOnline.ts";

export function MerchantHeader({ title, subtitle }: { readonly title: ReactNode; readonly subtitle?: ReactNode }) {
  const t = useT();
  const { status } = useStore();
  const online = useOnline();
  const openPalette = useOpenPalette();
  const shown = online ? status : ({ kind: "offline" } as const);
  return (
    <TopBar
      title={title}
      subtitle={subtitle}
      scope={<StoreScope />}
      status={<><StoreStatusPill status={shown} /><ConnectionDot state={online ? "live" : "down"} /></>}
      actions={
        <>
          <StoreControls />
          <button type="button" onClick={openPalette} aria-label={t("shell.command.open")}
            className="grid size-11 place-items-center rounded-sm text-ink-subtle transition-colors hover:bg-sunken hover:text-ink sm:hidden">
            <Icon icon={SearchIcon} size={18} />
          </button>
          <PreferencesMenu />
        </>
      }
    />
  );
}
