// View switcher placed directly above the content it switches (switchboard pattern). Radix Tabs handles
// arrow keys, roving focus and aria-selected; the active marker slides between tabs (shared layout).
"use client";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Tabs } from "radix-ui";
import { useId, type ReactNode } from "react";

export interface ViewTab { readonly value: string; readonly label: ReactNode; readonly count?: number }

export interface ViewTabsProps {
  readonly tabs: readonly ViewTab[];
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly label: string;
  readonly children: ReactNode;
  readonly trailing?: ReactNode;
}

export function ViewTabs({ tabs, value, onValueChange, label, children, trailing }: ViewTabsProps) {
  const group = useId();
  const reduce = useReducedMotion();
  return (
    <Tabs.Root value={value} onValueChange={onValueChange}>
      <div className="flex items-center justify-between gap-3 border-b border-line">
        <LayoutGroup id={group}>
          <Tabs.List aria-label={label} className="-mb-px flex -ml-1 gap-4 overflow-x-auto">
            {tabs.map((t) => (
              <Tabs.Trigger key={t.value} value={t.value}
                className="relative inline-flex min-h-11 focus-visible:-outline-offset-2 items-center gap-2 px-1 text-[15px] whitespace-nowrap text-ink-subtle transition-colors hover:text-ink data-[state=active]:font-medium data-[state=active]:text-ink">
                {t.label}
                {t.count !== undefined ? <span className="m-tnum font-display text-[13px] text-ink-subtle">{t.count}</span> : null}
                {t.value === value ? (
                  <motion.span layoutId="tab-marker" aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-accent"
                    transition={reduce ? { duration: 0 } : { type: "tween", duration: 0.24, ease: [0.22, 1, 0.36, 1] }} />
                ) : null}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </LayoutGroup>
        {trailing ? <div className="hidden shrink-0 items-center gap-2 sm:flex">{trailing}</div> : null}
      </div>
      {children}
    </Tabs.Root>
  );
}

export const ViewPanel = Tabs.Content;
