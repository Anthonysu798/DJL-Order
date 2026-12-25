// The bar on top of every console page: where you are, search, what waits for you, your account. It stays put while the
// page scrolls under it.
"use client";
import { useT } from "@maple/i18n";
import { Brand, Icon, SearchIcon, SidebarLeftIcon } from "@maple/ui";
import { useEffect, useState, type ReactNode } from "react";

/** The key that opens search, as this keyboard names it. Empty until the page runs in the browser. */
function useSearchKey(): string {
  const [key, setKey] = useState("");
  useEffect(() => { setKey(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"); }, []);
  return key;
}

export interface ConsoleTopBarProps {
  readonly group: string | null;
  readonly page: string | null;
  readonly onMenu: () => void;
  readonly onSearch: () => void;
  readonly children: ReactNode;
}

const round = "grid size-11 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-100 hover:bg-sunken hover:text-ink";

export function ConsoleTopBar({ group, page, onMenu, onSearch, children }: ConsoleTopBarProps) {
  const t = useT();
  const key = useSearchKey();
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1 border-b border-line bg-surface pr-2 pl-1.5 sm:pr-4 md:pl-6">
      <button type="button" onClick={onMenu} aria-label={t("staffConsole.menu.open")} className={`${round} md:hidden`}><Icon icon={SidebarLeftIcon} size={20} /></button>
      <div className="ml-1 md:hidden"><Brand /></div>
      <p className="hidden min-w-0 items-center gap-2 truncate text-sm md:flex">
        {group ? <><span className="text-ink-subtle">{group}</span><span aria-hidden className="text-line-strong">/</span></> : null}
        {page ? <span className="truncate font-medium text-ink">{page}</span> : null}
      </p>
      <div className="flex-1" />
      <button type="button" onClick={onSearch} className="mr-2 hidden h-9 w-64 items-center gap-2 rounded-sm border border-line bg-bg px-2.5 text-sm text-ink-subtle transition-colors duration-100 hover:border-line-strong hover:text-ink lg:flex">
        <Icon icon={SearchIcon} size={16} />
        <span className="flex-1 text-left">{t("staffConsole.search")}</span>
        {key ? <kbd className="m-keycap">{key}</kbd> : null}
      </button>
      <button type="button" onClick={onSearch} aria-label={t("staffConsole.search")} className={`${round} lg:hidden`}><Icon icon={SearchIcon} size={20} /></button>
      {children}
    </header>
  );
}
