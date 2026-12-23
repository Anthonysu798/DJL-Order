// Buttons (shadcn/ui pattern: cva variants). Primary is the one filled button in a view; 44px min target;
// busy blocks double submit (UX-006-3). Press is a tiny scale-down, never a bounce.
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon, SpinnerIcon, type IconGlyph } from "../icons/index.ts";
import { cn } from "./cx.ts";

export const buttonVariants = cva(
  [
    "inline-flex select-none items-center justify-center rounded-sm font-medium whitespace-nowrap",
    "transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        primary: "bg-accent text-on-accent hover:bg-accent-hover disabled:bg-accent-wash disabled:text-ink-subtle disabled:opacity-100",
        secondary: "border border-line-strong text-ink hover:border-ink-subtle hover:bg-[color-mix(in_srgb,var(--m-ink)_4%,transparent)]",
        ghost: "text-ink-muted hover:bg-accent-wash hover:text-ink",
        danger: "border border-line-strong text-danger hover:border-danger hover:bg-danger-wash",
      },
      size: {
        sm: "min-h-9 pointer-coarse:min-h-11 gap-1.5 px-3 text-sm",
        md: "min-h-11 gap-2 px-4 text-[15px]",
        lg: "min-h-14 gap-2.5 px-6 text-base",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  readonly icon?: IconGlyph;
  readonly busy?: boolean;
  /** A ghost button at the edge of a column: its words, not its hover plate, line up with the text there. */
  readonly flush?: "start" | "end";
  readonly children?: ReactNode;
}

const FLUSH = { start: { sm: "-ml-3", md: "-ml-4", lg: "-ml-6" }, end: { sm: "-mr-3", md: "-mr-4", lg: "-mr-6" } } as const;

export function Button({ variant, size, icon, busy = false, flush, children, className, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined}
      className={cn(buttonVariants({ variant, size }), flush && FLUSH[flush][size ?? "md"], className)} {...rest}>
      {busy ? <Icon icon={SpinnerIcon} className="animate-spin" /> : icon ? <Icon icon={icon} /> : null}
      {children}
    </button>
  );
}
