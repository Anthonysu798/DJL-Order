// Left navigation: a flush white panel with every page named. From 900px the names sit beside the icons, in groups, and
// the panel can be folded; from 600px, or folded, it is a rail with each name under its icon. Under 600px a tab bar.
// The dark plate behind the current page springs from row to row (shared layout). See docs/DESIGN.md.
"use client";
import { useT } from "@maple/i18n";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Icon, SearchIcon, SidebarLeftIcon } from "../icons/index.ts";
import { cn, Count, Kbd } from "../primitives/index.ts";
import { BrandMark } from "./Brand.tsx";
import type { LinkComponent, NavItem } from "./types.ts";

export interface SidebarProps {
  readonly items: readonly NavItem[];
  /** Named over the first group, e.g. "Daily". */
  readonly label?: string;
  readonly secondary?: readonly NavItem[];
  readonly secondaryLabel?: string;
  readonly current: string;
  readonly Link: LinkComponent;
  readonly brand: React.ReactNode;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  /** Opens search. Without it the panel has no search row. */
  readonly onSearch?: () => void;
}

const isActive = (current: string, href: string) => current === href || (href.split("/").length > 2 && current.startsWith(`${href}/`));
const SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;
const HOVER = "hover:bg-[color-mix(in_srgb,var(--m-ink)_6%,transparent)] hover:text-ink";
/** A row: stacked in the rail, in one line when the panel is wide. */
const ROW = "group relative flex min-h-[58px] w-full flex-col items-center justify-center gap-1 rounded-sm px-1 text-[11px] leading-tight font-medium transition-colors duration-200";
const ROW_WIDE = "min-[900px]:min-h-11 min-[900px]:flex-row min-[900px]:justify-start min-[900px]:gap-3 min-[900px]:px-3 min-[900px]:text-[14.5px]";

function Row({ item, active, wide, Link }: { readonly item: NavItem; readonly active: boolean; readonly wide: boolean; readonly Link: LinkComponent }) {
  const reduce = useReducedMotion();
  return (
    <li className="relative">
      {active ? <motion.span layoutId="nav-plate" aria-hidden className="absolute inset-0 rounded-sm bg-ink" transition={reduce ? { duration: 0 } : SPRING} /> : null}
      <Link href={item.href} aria-current={active ? "page" : undefined} title={item.label}
        className={cn(ROW, wide && ROW_WIDE, "focus-visible:rounded-sm", active ? "text-bg" : cn("text-ink-muted", HOVER))}>
        <Icon icon={item.icon} size={20} className="shrink-0 transition-transform duration-300 ease-[var(--ease-spring)] group-active:scale-90" />
        <span className={cn("max-w-full truncate", wide && "min-[900px]:flex-1")}>{item.label}</span>
        {item.badge ? <Count value={item.badge} tone="accent" className={cn("absolute top-1 right-2.5", wide && "min-[900px]:static")} /> : null}
      </Link>
    </li>
  );
}

function Group({ label, items, wide, first, current, Link }: {
  readonly label?: string | undefined; readonly items: readonly NavItem[]; readonly wide: boolean; readonly first: boolean; readonly current: string; readonly Link: LinkComponent;
}) {
  return (
    <div role="group" aria-label={label} className={cn(!first && "mt-3 border-t border-line pt-3", !first && wide && "min-[900px]:mt-1 min-[900px]:border-0 min-[900px]:pt-0")}>
      {label ? <p aria-hidden className={cn("hidden px-3 pt-4 pb-1.5 text-xs font-medium text-ink-subtle", wide && "min-[900px]:block")}>{label}</p> : null}
      <ul className="flex flex-col gap-0.5">{items.map((item) => <Row key={item.href} item={item} active={isActive(current, item.href)} wide={wide} Link={Link} />)}</ul>
    </div>
  );
}

function SearchRow({ wide, onSearch }: { readonly wide: boolean; readonly onSearch: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onSearch} aria-label={t("shell.command.open")}
      className={cn(ROW, "mb-2 text-ink-muted", HOVER, wide && cn(ROW_WIDE, "min-[900px]:mb-1 min-[900px]:border min-[900px]:border-line min-[900px]:bg-bg min-[900px]:text-sm min-[900px]:font-normal min-[900px]:text-ink-subtle"))}>
      <Icon icon={SearchIcon} size={wide ? 18 : 20} className="shrink-0" />
      <span className={cn("max-w-full truncate", wide && "min-[900px]:flex-1 min-[900px]:text-left")}>{t("shell.nav.search")}</span>
      <span className={cn("hidden", wide && "min-[900px]:inline-flex")}><Kbd>⌘K</Kbd></span>
    </button>
  );
}

export function Sidebar({ items, label, secondary = [], secondaryLabel, current, Link, brand, collapsed, onToggle, onSearch }: SidebarProps) {
  const t = useT();
  const wide = !collapsed;
  return (
    <nav aria-label={t("shell.nav.label")}
      className={cn("sticky top-0 hidden h-dvh w-[84px] shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none sm:flex", wide && "min-[900px]:w-[236px]")}>
      <div className={cn("flex min-h-16 shrink-0 flex-col items-center justify-center gap-1 border-b border-line px-3 py-2.5", !wide && "min-[900px]:border-b-0 min-[900px]:pb-0", wide && "min-[900px]:flex-row min-[900px]:justify-between min-[900px]:gap-2 min-[900px]:py-0 min-[900px]:pr-2 min-[900px]:pl-4")}>
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark />
          <div className={cn("hidden min-w-0", wide && "min-[900px]:block")}>{brand}</div>
        </div>
        <button type="button" onClick={onToggle} aria-label={t(collapsed ? "shell.expand" : "shell.collapse")} aria-expanded={!collapsed}
          className={cn("m-press hidden size-11 shrink-0 place-items-center rounded-sm text-ink-subtle min-[900px]:grid", HOVER)}>
          <Icon icon={SidebarLeftIcon} size={18} />
        </button>
      </div>
      <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-3", wide && "min-[900px]:px-3")}>
        {onSearch ? <SearchRow wide={wide} onSearch={onSearch} /> : null}
        <LayoutGroup id="sidebar">
          <Group label={label} items={items} wide={wide} first current={current} Link={Link} />
          {secondary.length ? <Group label={secondaryLabel} items={secondary} wide={wide} first={false} current={current} Link={Link} /> : null}
        </LayoutGroup>
      </div>
    </nav>
  );
}

export function BottomBar({ items, current, Link }: Pick<SidebarProps, "items" | "current" | "Link">) {
  const t = useT();
  const primary = items.filter((i) => i.primary);
  return (
    <nav aria-label={t("shell.nav.label")} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-1.5 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] sm:hidden">
      {/* Five fit a phone. The staff console has more: the row scrolls, and the cut-off item shows there is more. */}
      <ul className="grid gap-0.5 overflow-x-auto" style={{ gridTemplateColumns: `repeat(${primary.length}, minmax(${primary.length > 5 ? "82px" : "0"}, 1fr))` }}>
        {primary.map((item) => {
          const active = isActive(current, item.href);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined}
                className={cn("relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-sm text-[11px] font-medium transition-[background-color,color,scale] duration-200 active:scale-95 focus-visible:-outline-offset-2", active ? "bg-ink text-bg" : "text-ink-muted")}>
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
