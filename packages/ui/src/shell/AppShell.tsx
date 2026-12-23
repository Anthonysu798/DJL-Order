// Dashboard frame shared by merchant (/m) and admin (/admin): skip link, sidebar/rail/bottom bar, main column.
"use client";
import { useT } from "@maple/i18n";
import { useEffect, useState, type ReactNode } from "react";
import { BottomBar, Sidebar } from "./Sidebar.tsx";
import type { LinkComponent, NavItem } from "./types.ts";

export interface AppShellProps {
  readonly nav: readonly NavItem[];
  readonly secondaryNav?: readonly NavItem[];
  readonly secondaryLabel?: string;
  readonly current: string;
  readonly Link: LinkComponent;
  readonly brand: ReactNode;
  readonly banner?: ReactNode;
  readonly children: ReactNode;
}

const KEY = "maple.sidebar.collapsed";

export function AppShell({ nav, secondaryNav, secondaryLabel, current, Link, brand, banner, children }: AppShellProps) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(window.localStorage.getItem(KEY) === "1"); }, []);
  const toggle = () => setCollapsed((c) => { window.localStorage.setItem(KEY, c ? "0" : "1"); return !c; });

  return (
    <div className="flex min-h-dvh bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-4 focus:py-2 focus:shadow-pop">
        {t("shell.skipToContent")}
      </a>
      <Sidebar items={nav} secondary={secondaryNav} secondaryLabel={secondaryLabel} current={current} Link={Link} brand={brand} collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col pb-16 sm:pb-0">
        {banner}
        <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">{children}</main>
      </div>
      <BottomBar items={nav} current={current} Link={Link} />
    </div>
  );
}

/** Content width + gutters used under the TopBar. */
export function PageBody({ children, wide = false }: { readonly children: ReactNode; readonly wide?: boolean }) {
  return <div className={`mx-auto flex w-full flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8 ${wide ? "max-w-none" : "max-w-[1440px]"}`}>{children}</div>;
}
