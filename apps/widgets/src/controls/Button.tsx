// 44px buttons (06 §8 touch targets). `busy` blocks double submits and is announced via aria-busy.
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "quiet" | "danger";

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  readonly variant?: Variant;
  readonly block?: boolean;
  readonly busy?: boolean;
  readonly children: ReactNode;
}

export function Button({ variant = "secondary", block = false, busy = false, disabled, children, type = "button", ...rest }: ButtonProps) {
  const cls = ["w-btn", variant === "secondary" ? "" : `w-btn--${variant}`, block ? "w-btn--block" : ""].filter(Boolean).join(" ");
  return (
    <button type={type} className={cls} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {children}
    </button>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "aria-label"> {
  /** Required: icon-only buttons need an accessible name (WCAG 4.1.2). */
  readonly label: string;
  /** Lines the glyph up with the card's right edge. */
  readonly edge?: boolean;
  readonly children: ReactNode;
}

export function IconButton({ label, edge = false, children, type = "button", ...rest }: IconButtonProps) {
  return (
    <button type={type} className={`w-btn w-btn--icon w-btn--quiet${edge ? " w-btn--edge" : ""}`} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}
