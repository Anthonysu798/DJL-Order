// Left navigation on a floating glass card: full labels ≥ 1280px (collapsible), icon rail 600–1279px, floating tab bar
// under 600px. The dark plate behind the current page springs from row to row (shared layout).
"use client";
import { useT } from "@maple/i18n";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Icon, SidebarLeftIcon } from "../icons/index.ts";
import { cn, Count } from "../primitives/index.ts";
import type { LinkComponent, NavItem } from "./types.ts";

export interface SidebarProps {
  readonly items: readonly NavItem[];
  readonly secondary?: readonly NavItem[];
  readonly secondaryLabel?: string;
  readonly current: string;
  readonly Link: LinkComponent;
  readonly brand: React.ReactNode;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
}

const isActive = (current: string, href: string) => current === href || (href.split("/").length > 2 && current.startsWith(`${href}/`));
const SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;

export function Sidebar({ items, secondary = [], secondaryLabel, current, Link, brand, collapsed, onToggle }: SidebarProps) {
  const t = useT();
  const reduce = useReducedMotion();
  const wide = !collapsed;
  const row = (item: NavItem) => {
    const active = isActive(current, item.href);
    return (
      <li key={item.href} className="relative">
        {active ? (
          <motion.span layoutId="nav-plate" aria-hidden className="absolute inset-0 rounded-md bg-ink shadow-card"
            transition={reduce ? { duration: 0 } : SPRING} />
        ) : null}
        <Link href={item.href} aria-current={active ? "page" : undefined} title={item.label}
          className={cn(
            "group relative flex min-h-12 items-center gap-3 rounded-md px-3.5 text-[15px] font-medium transition-colors duration-200 focus-visible:rounded-md",
            active ? "text-bg" : "text-ink-muted hover:bg-[color-mix(in_srgb,var(--m-ink)_6%,transparent)] hover:text-ink",
            wide ? "justify-center lg:justify-start" : "justify-center",
          )}>
          <Icon icon={item.icon} size={20} className="shrink-0 transition-transform duration-300 ease-[var(--ease-spring)] group-hover:scale-112 group-active:scale-90" />
          <span className={cn("truncate", wide ? "hidden lg:inline" : "sr-only")}>{item.label}</span>
          {item.badge ? (
            <Count value={item.badge} tone="accent" className={wide ? "absolute top-0.5 right-0.5 lg:static lg:ml-auto" : "absolute top-0.5 right-0.5"} />
          ) : null}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label={t("shell.nav.label")}
      className={cn("sticky top-0 hidden h-dvh shrink-0 p-3 sm:block", wide ? "w-[96px] lg:w-[264px]" : "w-[96px]")}>
      <div className="m-card m-glass flex h-full flex-col overflow-y-auto p-3">
      <div className="flex min-h-11 items-center justify-between gap-2 pb-4 lg:pl-3">
        <div className={cn(wide ? "hidden lg:block" : "hidden")}>{brand}</div>
        <button type="button" onClick={onToggle} aria-label={t(collapsed ? "shell.expand" : "shell.collapse")} aria-expanded={!collapsed}
          className="hidden size-11 m-press place-items-center rounded-full text-ink-subtle hover:bg-[color-mix(in_srgb,var(--m-ink)_6%,transparent)] hover:text-ink lg:grid">
          <Icon icon={SidebarLeftIcon} size={19} />
        </button>
      </div>
      <LayoutGroup id="sidebar">
        <ul className="flex flex-col gap-1">{items.map(row)}</ul>
        {secondary.length ? (
          <div className="mt-auto flex flex-col gap-2">
            {secondaryLabel && wide ? <p className="hidden px-3 text-xs text-ink-subtle lg:block">{secondaryLabel}</p> : null}
            <ul className="flex flex-col gap-1">{secondary.map(row)}</ul>
          </div>
        ) : null}
      </LayoutGroup>
      </div>
    </nav>
  );
}

export function BottomBar({ items, current, Link }: Pick<SidebarProps, "items" | "current" | "Link">) {
  const t = useT();
  const primary = items.filter((i) => i.primary);
  return (
    <nav aria-label={t("shell.nav.label")} className="m-card m-glass fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 p-1.5 shadow-pop sm:hidden">
      {/* Five fit a phone. The staff console has more: the row scrolls, and the cut-off item shows there is more. */}
      <ul className="grid gap-0.5 overflow-x-auto" style={{ gridTemplateColumns: `repeat(${primary.length}, minmax(${primary.length > 5 ? "82px" : "0"}, 1fr))` }}>
        {primary.map((item) => {
          const active = isActive(current, item.href);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined}
                className={cn("relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-md text-[11px] font-medium transition-[background-color,color,scale] duration-200 active:scale-95 focus-visible:-outline-offset-2", active ? "bg-ink text-bg" : "text-ink-muted")}>
                <Icon icon={item.icon} size={20} />
                {item.label}
                {item.badge ? <Count value={item.badge} tone="accent" className="absolute top-1 left-1/2 ml-2" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
