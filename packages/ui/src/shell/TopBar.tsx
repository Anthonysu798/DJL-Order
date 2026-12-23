// Page header: a floating glass bar with the store, its live status and the two most-used controls; the page title is
// set large under it and scrolls away with the page. Sticky from 600px; on phones the orders get the screen.
import type { ReactNode } from "react";
import { cn } from "../primitives/index.ts";

export interface TopBarProps {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly scope?: ReactNode;
  readonly status?: ReactNode;
  readonly actions?: ReactNode;
  /** One small control: it stays beside the scope on a phone instead of taking its own row. */
  readonly actionsBeside?: boolean;
}

export function TopBar({ title, subtitle, scope, status, actions, actionsBeside = false }: TopBarProps) {
  return (
    <>
      <header className="relative z-20 px-4 pt-3 sm:sticky sm:top-0 sm:pr-6 sm:pl-3">
        <div className="m-card m-glass mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5 sm:rounded-full">
          {scope ? <div className="flex min-w-0 items-center gap-2">{scope}</div> : null}
          {status ? <div className="flex min-w-0 items-center gap-3">{status}</div> : null}
          <div className="hidden flex-1 sm:block" />
          {actions ? <div className={cn("flex items-center gap-1 sm:w-auto", actionsBeside ? "ml-auto sm:ml-0" : "w-full")}>{actions}</div> : null}
        </div>
      </header>
      <div className="mx-auto w-full max-w-[1440px] px-4 pt-7 pb-1 sm:pr-6 sm:pl-3">
        <h1 className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-display text-[44px] leading-none font-medium tracking-[-0.03em] text-ink sm:text-[52px]">
          {title}
          {subtitle ? <span className="font-sans text-base font-normal tracking-normal text-ink-muted">{subtitle}</span> : null}
        </h1>
      </div>
    </>
  );
}
