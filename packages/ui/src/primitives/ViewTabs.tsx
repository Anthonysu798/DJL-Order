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
      <div className="flex items-center justify-between gap-3">
        <LayoutGroup id={group}>
          <Tabs.List aria-label={label} className="m-card flex max-w-full gap-1 overflow-x-auto rounded-full! p-1">
            {tabs.map((t) => (
              <Tabs.Trigger key={t.value} value={t.value}
                className="relative isolate inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-medium whitespace-nowrap text-ink-muted transition-colors duration-200 hover:text-ink focus-visible:rounded-full focus-visible:-outline-offset-2 data-[state=active]:text-bg">
                {t.label}
                {t.count !== undefined ? <span className="m-tnum text-[13px] opacity-80">{t.count}</span> : null}
                {t.value === value ? (
                  <motion.span layoutId="tab-marker" aria-hidden className="absolute inset-0 -z-10 rounded-full bg-ink"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }} />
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
