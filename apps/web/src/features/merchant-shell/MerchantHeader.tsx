// Every /m page header: title + store scope, live status, store controls, search and preferences.
"use client";
import { useT } from "@maple/i18n";
import { ConnectionDot, Icon, Kbd, SearchIcon, StoreStatusPill, TopBar } from "@maple/ui";
import type { ReactNode } from "react";
import { useOpenPalette } from "./PaletteContext.ts";
import { PreferencesMenu } from "./PreferencesMenu.tsx";
import { StoreControls } from "./StoreControls.tsx";
import { useStore } from "./StoreContext.tsx";
import { StoreScope } from "./StoreScope.tsx";
import { useOnline } from "./useOnline.ts";

export function MerchantHeader({ title, subtitle, theme }: { readonly title: ReactNode; readonly subtitle?: ReactNode; readonly theme: "light" | "dark" | "system" }) {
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
            className="hidden min-h-11 items-center gap-2 rounded-sm px-3 text-sm text-ink-subtle transition-colors hover:bg-sunken hover:text-ink md:inline-flex">
            <Icon icon={SearchIcon} size={17} /><Kbd>⌘K</Kbd>
          </button>
          <PreferencesMenu theme={theme} />
        </>
      }
    />
  );
}
