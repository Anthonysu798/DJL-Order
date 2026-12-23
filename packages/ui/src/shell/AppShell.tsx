// Dashboard frame shared by merchant (/m) and admin (/admin): the sky behind everything, skip link, floating sidebar or
// bottom bar, main column. Pages hand over to each other with a short view transition; the frame stays put.
"use client";
import { useT } from "@maple/i18n";
import { useEffect, useState, ViewTransition, type ReactNode } from "react";
import { BottomBar, Sidebar } from "./Sidebar.tsx";
import type { Daypart } from "./daypart.ts";
import type { LinkComponent, NavItem } from "./types.ts";

export interface AppShellProps {
  readonly nav: readonly NavItem[];
  readonly secondaryNav?: readonly NavItem[];
  readonly secondaryLabel?: string;
  readonly current: string;
  readonly Link: LinkComponent;
  readonly brand: ReactNode;
  readonly banner?: ReactNode;
  readonly daypart?: Daypart;
  readonly children: ReactNode;
}

const KEY = "maple.sidebar.collapsed";

export function AppShell({ nav, secondaryNav, secondaryLabel, current, Link, brand, banner, daypart = "midday", children }: AppShellProps) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(window.localStorage.getItem(KEY) === "1"); }, []);
  const toggle = () => setCollapsed((c) => { window.localStorage.setItem(KEY, c ? "0" : "1"); return !c; });

  return (
    <div data-daypart={daypart} className="m-sky flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:shadow-pop">
        {t("shell.skipToContent")}
      </a>
      <Sidebar items={nav} secondary={secondaryNav} secondaryLabel={secondaryLabel} current={current} Link={Link} brand={brand} collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col pb-24 sm:pb-0">
        {banner ? <div className="px-4 pt-3 sm:pr-6 sm:pl-3">{banner}</div> : null}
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
  return <div className={`mx-auto flex w-full flex-col gap-6 px-4 pt-4 pb-10 sm:pr-6 sm:pl-3 ${wide ? "max-w-none" : "max-w-[1440px]"}`}>{children}</div>;
}
