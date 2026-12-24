// A box to tick in a form (shadcn/ui Checkbox on Radix). Never ticked beforehand where it means consent (AGENTS §5).
"use client";
import { Checkbox as Radix } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { Icon, TickIcon } from "../icons/index.ts";
import { cn } from "./cx.ts";

export function Checkbox({ className, ...props }: ComponentProps<typeof Radix.Root>) {
  return (
    <Radix.Root
      className={cn(
        "relative grid size-5 shrink-0 cursor-pointer place-items-center rounded-[5px] border border-field bg-surface text-surface transition-colors duration-150 focus-visible:rounded-[5px]",
        "after:absolute after:-inset-3 hover:border-ink data-[state=checked]:border-ink data-[state=checked]:bg-ink disabled:cursor-default disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Radix.Indicator><Icon icon={TickIcon} size={16} strokeWidth={2.2} /></Radix.Indicator>
    </Radix.Root>
  );
}

export interface CheckRowProps {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly name?: string;
  readonly className?: string;
}

export function CheckRow({ label, hint, checked, onChange, disabled, name, className }: CheckRowProps) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-3 py-2.5", className)}>
      <Checkbox id={id} name={name} checked={checked} disabled={disabled} aria-describedby={hint ? `${id}-hint` : undefined} onCheckedChange={(v) => onChange(v === true)} className="mt-px" />
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-[15px] leading-[22px] text-ink">{label}</label>
        {hint ? <p id={`${id}-hint`} className="mt-1 text-sm text-ink-subtle">{hint}</p> : null}
      </div>
    </div>
  );
}
