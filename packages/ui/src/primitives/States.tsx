// The four states every view has besides "loaded": skeleton, empty, error, offline banner.
import type { ReactNode } from "react";
import { AlertIcon, Icon, InfoIcon, OfflineIcon, type IconGlyph } from "../icons/index.ts";
import { cn as cx } from "./cx.ts";

export function Skeleton({ className }: { readonly className?: string }) {
  return <div aria-hidden className={cx("m-skeleton rounded-sm", className)} />;
}

export interface EmptyStateProps {
  readonly icon?: IconGlyph;
  readonly title: ReactNode;
  readonly body?: ReactNode;
  readonly action?: ReactNode;
  readonly compact?: boolean;
}

export function EmptyState({ icon, title, body, action, compact }: EmptyStateProps) {
  return (
    <div className={cx("flex flex-col items-start", compact ? "gap-1.5 py-4" : "gap-2 py-8")}>
      {icon ? <Icon icon={icon} size={24} className="mb-2 text-ink-subtle" /> : null}
      <p className={cx("font-display font-medium text-balance text-ink", compact ? "text-[17px]" : "text-[22px] leading-tight")}>{title}</p>
      {body ? <p className="max-w-[52ch] text-[15px] text-ink-muted">{body}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

type BannerTone = "info" | "warning" | "danger" | "offline";
const BANNER: Record<BannerTone, { cls: string; icon: IconGlyph }> = {
  info: { cls: "bg-sunken text-ink-muted", icon: InfoIcon },
  warning: { cls: "bg-warning-wash text-ink", icon: AlertIcon },
  danger: { cls: "bg-danger-wash text-danger", icon: AlertIcon },
  offline: { cls: "bg-ink text-bg", icon: OfflineIcon },
};

export interface BannerProps {
  readonly tone?: BannerTone;
  readonly children: ReactNode;
  readonly action?: ReactNode;
  readonly className?: string;
}

/** role=status: announced politely; errors that block payment use their own assertive region (07 §9.6). */
export function Banner({ tone = "info", children, action, className }: BannerProps) {
  const t = BANNER[tone];
  return (
    <div role="status" className={cx("flex items-center gap-3 rounded-md px-4 py-3 text-sm", t.cls, className)}>
      <Icon icon={t.icon} className="shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
