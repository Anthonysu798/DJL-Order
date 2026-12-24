// The four states every view has besides "loaded": skeleton, empty, error, offline banner.
import type { ReactNode } from "react";
import { AlertIcon, CheckCircleIcon, Icon, InfoIcon, OfflineIcon, type IconGlyph } from "../icons/index.ts";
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
    <div className={cx("flex items-start", compact ? "flex-row items-center gap-4 py-4" : "flex-col gap-2 py-8")}>
      {icon ? <span className={cx(compact ? "size-11" : "mb-3 size-14", "m-hatch grid shrink-0 place-items-center rounded-md border border-line bg-surface text-ink")}><Icon icon={icon} size={compact ? 20 : 24} /></span> : null}
      <div className="min-w-0">
      <p className={cx("font-display font-medium text-balance text-ink", compact ? "text-[17px]" : "text-[22px] leading-tight")}>{title}</p>
      {body ? <p className={cx("max-w-[52ch] text-[15px] text-ink-muted", compact ? "mt-0.5" : "mt-2")}>{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
      </div>
    </div>
  );
}

type BannerTone = "info" | "success" | "warning" | "danger" | "offline";
const BANNER: Record<BannerTone, { cls: string; icon: IconGlyph }> = {
  info: { cls: "border border-line bg-surface text-ink-muted", icon: InfoIcon },
  success: { cls: "m-green", icon: CheckCircleIcon },
  warning: { cls: "bg-warning-wash text-ink", icon: AlertIcon },
  danger: { cls: "m-red", icon: AlertIcon },
  offline: { cls: "m-night", icon: OfflineIcon },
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
    <div role="status" className={cx("m-arrive flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-4 py-3 sm:flex-nowrap text-[15px] shadow-card", t.cls, className)}>
      <Icon icon={t.icon} className="shrink-0" />
      <div className="min-w-0 flex-1 basis-[calc(100%-32px)] sm:basis-0">{children}</div>
      {action}
    </div>
  );
}

const land = (el: HTMLElement | null) => { el?.focus(); };

/** Why the button just pressed in a sheet didn't work. It takes the focus, and with it the scroll: on a phone the sheet is
 *  longer than the screen, and the button is at the other end of it. */
export function SheetFault({ children }: { readonly children: ReactNode }) {
  return <div role="alert" tabIndex={-1} ref={land} className="rounded-md outline-none"><Banner tone="danger">{children}</Banner></div>;
}
