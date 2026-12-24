// Nothing here yet, or it did not load, on a flat page (shadcn/ui Empty): what is the case, what helps, one way on. For
// cards on the dashboard, use EmptyState. `page` stands alone in the middle of the screen.
import type { ReactNode } from "react";
import { Icon, type IconGlyph } from "../icons/index.ts";
import { cn } from "./cx.ts";

export interface BlankProps {
  readonly icon?: IconGlyph;
  /** Pass a heading element when nothing else on the page is one. */
  readonly title: ReactNode;
  readonly body?: ReactNode;
  readonly action?: ReactNode;
  readonly page?: boolean;
}

export function Blank({ icon, title, body, action, page = false }: BlankProps) {
  return (
    <div className={cn("flex flex-col", page ? "items-center py-16 text-center sm:py-24" : "items-start py-6")}>
      {icon ? <Icon icon={icon} size={28} className="mb-4 text-ink-subtle" /> : null}
      <div className={cn("font-bold text-balance text-ink", page ? "text-[28px] leading-8 tracking-[-0.01em]" : "text-xl leading-7")}>{title}</div>
      {body ? <p className="mt-1.5 max-w-[48ch] text-[15px] text-pretty text-ink-muted">{body}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
