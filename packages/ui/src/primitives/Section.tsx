// A part of a flat page: a heading, what can be done with it at the right, then the content. No box; the page puts a thin
// rule between two of them. For cards on the sky, use Panel.
import type { ReactNode } from "react";
import { cn } from "./cx.ts";

export interface SectionProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
}

export function Section({ title, description, actions, children, className }: SectionProps) {
  return (
    <section className={cn("min-w-0", className)}>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-[17px] leading-6 font-medium text-ink">{title}</h2>
          {description ? <p className="mt-1 max-w-[60ch] text-sm text-ink-subtle">{description}</p> : null}
        </div>
        {actions ? <div className="-my-2.5 flex shrink-0 items-center">{actions}</div> : null}
      </header>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}
