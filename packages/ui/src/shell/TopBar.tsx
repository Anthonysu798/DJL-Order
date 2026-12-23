// Page header: a plain bar with the store, its live status and the two most-used controls; the page title scrolls with
// the page. Sticky from 600px; on phones it scrolls away so the orders get the screen.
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
      <header className="relative z-20 border-b border-line bg-bg sm:sticky sm:top-0">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
          {scope ? <div className="flex min-w-0 items-center gap-2">{scope}</div> : null}
          {status ? <div className="flex min-w-0 items-center gap-3">{status}</div> : null}
          <div className="hidden flex-1 sm:block" />
          {actions ? <div className={cn("flex items-center gap-2 sm:w-auto", actionsBeside ? "ml-auto sm:ml-0" : "w-full")}>{actions}</div> : null}
        </div>
      </header>
      <div className="mx-auto w-full max-w-[1440px] px-4 pt-8 pb-2 sm:px-6 lg:px-8">
        <h1 className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-display text-[32px] leading-tight font-medium tracking-[-0.02em] text-ink">
          {title}
          {subtitle ? <span className="font-sans text-[15px] font-normal tracking-normal text-ink-subtle">{subtitle}</span> : null}
        </h1>
      </div>
    </>
  );
}
