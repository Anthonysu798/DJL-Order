// Dashboard frame shared by merchant (/m) and admin (/admin): the flat ground behind everything, skip link, the sidebar or
// the phone's tab bar, main column. Pages hand over to each other with a short view transition; the frame stays put.
"use client";
import { useT } from "@maple/i18n";
import { useEffect, useState, ViewTransition, type ReactNode } from "react";
import { GroundLight } from "../feedback/index.ts";
import { BottomBar, Sidebar } from "./Sidebar.tsx";
import type { LinkComponent, NavItem } from "./types.ts";

export interface AppShellProps {
  readonly nav: readonly NavItem[];
  /** Named over the first group of the sidebar. */
  readonly navLabel?: string;
  readonly secondaryNav?: readonly NavItem[];
  readonly secondaryLabel?: string;
  readonly current: string;
  readonly Link: LinkComponent;
  readonly brand: ReactNode;
  readonly banner?: ReactNode;
  /** Opens search from the sidebar. */
  readonly onSearch?: () => void;
  readonly children: ReactNode;
}

const KEY = "maple.sidebar.collapsed";

export function AppShell({ nav, navLabel, secondaryNav, secondaryLabel, current, Link, brand, banner, onSearch, children }: AppShellProps) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(window.localStorage.getItem(KEY) === "1"); }, []);
  const toggle = () => setCollapsed((c) => { window.localStorage.setItem(KEY, c ? "0" : "1"); return !c; });

  return (
    <div className="m-ground flex min-h-dvh">
      <GroundLight />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:shadow-pop">
        {t("shell.skipToContent")}
      </a>
      <Sidebar items={nav} label={navLabel} secondary={secondaryNav} secondaryLabel={secondaryLabel} current={current} Link={Link} brand={brand} collapsed={collapsed} onToggle={toggle} onSearch={onSearch} />
      <div className="flex min-w-0 flex-1 flex-col pb-20 sm:pb-0">
        {banner ? <div className="px-4 pt-3 sm:px-6">{banner}</div> : null}
        <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
          <ViewTransition key={current} enter="m-page" exit="m-page" default="none"><div className="flex min-w-0 flex-1 flex-col">{children}</div></ViewTransition>
        </main>
      </div>
      <BottomBar items={nav} current={current} Link={Link} />
    </div>
  );
}

/** Content width + gutters used under the TopBar. */
export function PageBody({ children, wide = false }: { readonly children: ReactNode; readonly wide?: boolean }) {
  return <div className={`mx-auto flex w-full flex-col gap-6 px-4 pt-5 pb-10 sm:px-6 ${wide ? "max-w-none" : "max-w-[1440px]"}`}>{children}</div>;
}
