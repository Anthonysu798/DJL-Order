// Status as a small dot plus words in a quiet pill: the dot carries the hue, the words the meaning (WCAG 1.4.1).
import type { ReactNode } from "react";
import { Icon, type IconGlyph } from "../icons/index.ts";
import { cn } from "./cx.ts";

export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "accent";

const DOT: Record<Tone, string> = { neutral: "bg-line-strong", success: "bg-success", warning: "bg-attention", danger: "bg-danger", info: "bg-ink-subtle", accent: "bg-series-1" };

export interface StatusChipProps {
  readonly tone?: Tone;
  readonly icon?: IconGlyph;
  readonly children: ReactNode;
  readonly className?: string;
}

export function StatusDot({ tone = "neutral", className }: { readonly tone?: Tone; readonly className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT[tone], className)} />;
}

export function StatusChip({ tone = "neutral", icon, children, className }: StatusChipProps) {
  return (
    <span className={cn("inline-flex min-h-7 items-center gap-2 rounded-full bg-[color-mix(in_srgb,var(--m-ink)_6%,transparent)] px-2.5 text-[13px] leading-none font-medium whitespace-nowrap text-ink-muted", className)}>
      {icon ? <Icon icon={icon} size={16} className="text-ink-subtle" /> : <StatusDot tone={tone} />}
      {children}
    </span>
  );
}
