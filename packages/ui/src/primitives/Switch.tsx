// On or off, applied at once (shadcn/ui Switch on Radix). For a choice that is only sent with a form, use Checkbox.
"use client";
import { Switch as Radix } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "./cx.ts";

export function Switch({ className, ...props }: ComponentProps<typeof Radix.Root>) {
  return (
    <Radix.Root
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border border-field bg-surface p-[3px] transition-colors duration-150 focus-visible:rounded-full",
        "after:absolute after:-inset-x-1 after:-inset-y-2.5", // 44 px to touch
        "hover:border-ink data-[state=checked]:border-ink data-[state=checked]:bg-ink disabled:cursor-default disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Radix.Thumb className="block size-5 rounded-full bg-field transition-[transform,background-color] duration-150 ease-out data-[state=checked]:translate-x-5 data-[state=checked]:bg-surface" />
    </Radix.Root>
  );
}

export interface SwitchRowProps {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  /** The full name for a screen reader, when several rows on a page read the same. */
  readonly name?: string;
  /** An explanation that several rows share, by its id. */
  readonly describedBy?: string;
  readonly className?: string;
}

/** The words on the left, the switch at the right edge; a click on the words counts too. */
export function SwitchRow({ label, hint, checked, onChange, disabled, name, describedBy, className }: SwitchRowProps) {
  const id = useId();
  const described = [hint ? `${id}-hint` : null, describedBy].filter(Boolean).join(" ");
  return (
    <div className={cn("flex min-h-11 items-center justify-between gap-4", className)}>
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-[15px] text-ink">{label}</label>
        {hint ? <p id={`${id}-hint`} className="text-sm text-ink-subtle">{hint}</p> : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={name} aria-describedby={described || undefined} />
    </div>
  );
}
