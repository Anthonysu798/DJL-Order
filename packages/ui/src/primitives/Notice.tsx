// Something the page has to say, in place (shadcn/ui Alert): an icon, the words, at most one action. The icon carries the
// colour, the words the meaning. The caller sets role="alert" on what must interrupt.
import type { ReactNode } from "react";
import { AlertIcon, Icon, InfoIcon, OfflineIcon, TickIcon, type IconGlyph } from "../icons/index.ts";
import { cn } from "./cx.ts";

type NoticeTone = "info" | "success" | "warning" | "danger" | "offline";
const TONE: Record<NoticeTone, { icon: IconGlyph; mark: string; frame: string }> = {
  info: { icon: InfoIcon, mark: "text-ink-subtle", frame: "border-line-strong" },
  success: { icon: TickIcon, mark: "text-success", frame: "border-line-strong" },
  warning: { icon: AlertIcon, mark: "text-warning", frame: "border-line-strong" },
  danger: { icon: AlertIcon, mark: "text-danger", frame: "border-danger" },
  offline: { icon: OfflineIcon, mark: "text-ink-subtle", frame: "border-line-strong" },
};

export interface NoticeProps {
  readonly tone?: NoticeTone;
  readonly children: ReactNode;
  readonly action?: ReactNode;
  readonly role?: "status" | "alert";
  readonly className?: string;
}

export function Notice({ tone = "info", children, action, role = "status", className }: NoticeProps) {
  const t = TONE[tone];
  return (
    <div role={role} className={cn("flex flex-wrap items-center gap-x-3 gap-y-3 rounded-sm border bg-surface px-4 py-3 text-[15px] text-ink sm:flex-nowrap", t.frame, className)}>
      <Icon icon={t.icon} className={cn("mt-0.5 shrink-0 self-start", t.mark)} />
      <div className="min-w-0 flex-1 basis-[calc(100%-32px)] sm:basis-0">{children}</div>
      {action}
    </div>
  );
}
