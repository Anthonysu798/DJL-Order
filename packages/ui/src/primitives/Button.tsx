// Buttons (shadcn/ui pattern: cva variants). Primary is the one solid black button in a view; 44px min target; busy blocks
// double submit (UX-006-3). A press gives under the finger and light spreads from it (m-press, styles/motion.css).
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon, SpinnerIcon, type IconGlyph } from "../icons/index.ts";
import { cn } from "./cx.ts";

const variants = cva(
  [
    "inline-flex select-none items-center justify-center font-medium whitespace-nowrap",
    "disabled:pointer-events-none disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        primary: "m-heat disabled:bg-[color-mix(in_srgb,var(--m-ink)_9%,var(--m-surface))] disabled:text-ink-subtle disabled:opacity-100 disabled:shadow-none",
        secondary: "border border-line-strong bg-surface text-ink hover:border-ink hover:bg-sunken",
        ghost: "text-ink-muted hover:bg-[color-mix(in_srgb,var(--m-ink)_8%,transparent)] hover:text-ink",
        danger: "border border-line-strong bg-surface text-danger hover:border-danger hover:bg-danger-wash",
      },
      /** `key` has the corners of a field and goes down when pressed: for forms where the two stand together. */
      shape: { pill: "m-press rounded-full focus-visible:rounded-full", key: "m-key rounded-sm focus-visible:rounded-sm" },
      size: {
        sm: "min-h-9 pointer-coarse:min-h-11 gap-1.5 px-3.5 text-sm",
        md: "min-h-11 gap-2 text-[15px]",
        lg: "min-h-14 gap-2.5 text-base",
      },
    },
    // A ghost at the edge of a phone page is pulled out by its own padding, so that may not be wider than the 16px gutter.
    compoundVariants: [
      { variant: ["primary", "secondary", "danger"], size: "md", class: "px-5" },
      { variant: ["primary", "secondary", "danger"], size: "lg", class: "px-7" },
      { variant: "ghost", size: ["md", "lg"], class: "px-4" },
      { shape: "key", size: "lg", class: "min-h-12 px-6" },
      // Beside black, a second button is a grey plate, not an outline: it reads as a button without asking first.
      { shape: "key", variant: "secondary", class: "border-transparent bg-fill hover:border-transparent hover:bg-fill-hover" },
      { shape: "key", variant: "danger", class: "border-transparent bg-fill hover:border-transparent hover:bg-danger-wash" },
    ],
    defaultVariants: { variant: "secondary", size: "md", shape: "pill" },
  },
);

/** For links that look like a button. Where two variants set the same property, the later one stays alone in the result. */
export const buttonVariants = (props?: Parameters<typeof variants>[0]): string => cn(variants(props));

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof variants> {
  readonly icon?: IconGlyph;
  readonly busy?: boolean;
  /** A ghost button at the edge of a column: its words, not its hover plate, line up with the text there. */
  readonly flush?: "start" | "end";
  readonly children?: ReactNode;
}

const FLUSH = { start: { sm: "-ml-3.5", md: "-ml-4", lg: "-ml-4" }, end: { sm: "-mr-3.5", md: "-mr-4", lg: "-mr-4" } } as const;

export function Button({ variant, size, shape, icon, busy = false, flush, children, className, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined}
      className={cn(buttonVariants({ variant, size, shape }), flush && FLUSH[flush][size ?? "md"], className)} {...rest}>
      {busy ? <Icon icon={SpinnerIcon} className="animate-spin" /> : icon ? <Icon icon={icon} /> : null}
      {children}
    </button>
  );
}
