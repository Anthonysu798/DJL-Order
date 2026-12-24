// A section of a page: a rounded card with a title row (+ optional actions), then content. `tone` turns the whole card
// into the ember or the night panel, one of each per page at most; `paper` is the order pad. See docs/DESIGN.md.
import type { ReactNode } from "react";
import { cn } from "./cx.ts";

export interface PanelProps {
  readonly title?: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  readonly bodyClassName?: string;
  readonly as?: "section" | "div" | "article";
  /** An order or its price: written on the order pad, torn along the bottom. */
  readonly paper?: boolean;
  readonly tone?: "plain" | "ember" | "night";
}

export function Panel({ title, description, actions, children, className, bodyClassName, as: Tag = "section", paper = false, tone = "plain" }: PanelProps) {
  return (
    <Tag className={cn("min-w-0", paper ? "m-paper m-torn px-5 pt-5 sm:px-6 sm:pt-6" : cn("m-card m-reveal p-5 sm:p-6", tone === "plain" ? "m-glow" : tone === "ember" ? "m-ember" : "m-night"), className)}>
      {title || actions ? (
        <header className="relative mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-4">
          <div className="min-w-0 flex-1 basis-40">
            {title ? <h2 className="font-display text-[19px] leading-6 font-medium text-ink">{title}</h2> : null}
            {description ? <p className="mt-1 text-sm text-ink-subtle">{description}</p> : null}
          </div>
          {actions ? <div className="-my-2 flex shrink-0 items-center gap-1.5">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn("relative", bodyClassName)}>{children}</div>
    </Tag>
  );
}
