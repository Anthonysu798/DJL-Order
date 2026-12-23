// Left navigation on a quiet grey rail: full labels ≥ 1280px (collapsible), icon rail 600–1279px, bottom tab bar
// under 600px. The plate behind the current page slides between rows (shared layout).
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
const EASE = [0.22, 1, 0.36, 1] as const;

export function Sidebar({ items, secondary = [], secondaryLabel, current, Link, brand, collapsed, onToggle }: SidebarProps) {
  const t = useT();
  const reduce = useReducedMotion();
  const wide = !collapsed;
  const row = (item: NavItem) => {
    const active = isActive(current, item.href);
    return (
      <li key={item.href} className="relative">
        {active ? (
          <motion.span layoutId="nav-plate" aria-hidden className="absolute inset-0 rounded-sm bg-[color-mix(in_srgb,var(--m-ink)_7%,transparent)]"
            transition={reduce ? { duration: 0 } : { type: "tween", duration: 0.28, ease: EASE }} />
        ) : null}
        <Link href={item.href} aria-current={active ? "page" : undefined} title={item.label}
          className={cn(
            "relative flex min-h-11 items-center gap-3 rounded-sm px-3 text-[15px] transition-colors duration-150",
            active ? "font-medium text-ink" : "text-ink-muted hover:bg-[color-mix(in_srgb,var(--m-ink)_5%,transparent)] hover:text-ink",
            wide ? "justify-center lg:justify-start" : "justify-center",
          )}>
          <Icon icon={item.icon} size={18} className={active ? "text-ink" : "text-ink-subtle"} />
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
      className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col bg-rail px-3 py-4 sm:flex", wide ? "w-[72px] lg:w-[240px]" : "w-[72px]")}>
      <div className="flex min-h-11 items-center justify-between gap-2 pb-5 pl-3">
        <div className={cn(wide ? "hidden lg:block" : "hidden")}>{brand}</div>
        <button type="button" onClick={onToggle} aria-label={t(collapsed ? "shell.expand" : "shell.collapse")} aria-expanded={!collapsed}
          className="hidden size-11 place-items-center rounded-sm text-ink-subtle transition-colors hover:bg-[color-mix(in_srgb,var(--m-ink)_5%,transparent)] hover:text-ink lg:grid">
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
    </nav>
  );
}

export function BottomBar({ items, current, Link }: Pick<SidebarProps, "items" | "current" | "Link">) {
  const t = useT();
  const primary = items.filter((i) => i.primary);
  return (
    <nav aria-label={t("shell.nav.label")} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden">
      {/* Five fit a phone. The staff console has more: the row scrolls, and the cut-off item shows there is more. */}
      <ul className="grid overflow-x-auto" style={{ gridTemplateColumns: `repeat(${primary.length}, minmax(${primary.length > 5 ? "82px" : "0"}, 1fr))` }}>
        {primary.map((item) => {
          const active = isActive(current, item.href);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined}
                className={cn("relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px]", active ? "font-medium text-ink" : "text-ink-subtle")}>
                {active ? <span aria-hidden className="absolute top-0 h-0.5 w-8 rounded-full bg-accent" /> : null}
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
