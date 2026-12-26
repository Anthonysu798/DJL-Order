// Small pieces the checkout's parts share, drawn with the kit's classes (shop-kit/kit.css): a step with its heading, a
// button that can be busy, a message in one of three tones, and an amount that ticks when the server sends a new one.
"use client";
import { Alert02Icon, AlertCircleIcon, Icon, InformationCircleIcon } from "@maple/ui";
import { useId, useState, type ButtonHTMLAttributes, type ReactNode, type Ref } from "react";

interface BlockProps {
  readonly title: string;
  /** The first step has no rule above it. */
  readonly first?: boolean;
  /** At the end of the heading row (the price-hold time). */
  readonly aside?: ReactNode;
  readonly className?: string;
  /** For a step that takes the focus when it changes (the payment form opening, the order being confirmed). */
  readonly ref?: Ref<HTMLElement>;
  readonly children: ReactNode;
}

/** One step of the left column (the design's .blk): a heading row, then whatever the step holds. */
export function Block({ title, first = false, aside, className, ref, children }: BlockProps) {
  const id = useId();
  const classes = ["blk", first ? "first" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <section ref={ref} tabIndex={ref ? -1 : undefined} className={classes} aria-labelledby={id}>
      <div className="blk-h"><h2 id={id}>{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

interface CoButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The kit's look: black, a grey plate, or bare. */
  readonly look?: "k" | "plate" | "wb-ghost";
  /** A request is on its way: the button is off until the answer is back, so one press is one attempt (UX-006-3). */
  readonly busy?: boolean;
}

export function CoButton({ look = "k", busy = false, className, disabled, type = "button", children, ...rest }: CoButtonProps) {
  const classes = ["btn", look, "press", busy ? "busy" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={classes} {...rest}>
      {busy ? <span className="sp" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

const TONE = {
  danger: { look: "alert", icon: AlertCircleIcon },
  warning: { look: "alert co-warn", icon: Alert02Icon },
  info: { look: "alert co-info", icon: InformationCircleIcon },
} as const;

export function CoNotice({ tone, role, children }: { readonly tone: keyof typeof TONE; readonly role: "alert" | "status"; readonly children: ReactNode }) {
  return (
    <p className={TONE[tone].look} role={role}>
      <Icon icon={TONE[tone].icon} className="i" />
      <span>{children}</span>
    </p>
  );
}

/** An amount as the server gave it. When a new one arrives it rises into place once; the first one just stands there. */
export function Amount({ value }: { readonly value: string }) {
  const [first] = useState(value);
  return <span key={value} className={value === first ? "amt" : "amt go"}>{value}</span>;
}
