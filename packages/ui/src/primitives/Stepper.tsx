// Quantity control: two 44px buttons around the number. Labels name the thing being changed.
import { AddIcon, Icon, RemoveIcon } from "../icons/index.ts";
import { cn } from "./cx.ts";

export interface StepperProps {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (next: number) => void;
  readonly decreaseLabel: string;
  readonly increaseLabel: string;
  readonly disabled?: boolean;
  readonly className?: string;
}

const button = "m-press grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-[color-mix(in_srgb,var(--m-ink)_8%,transparent)] disabled:pointer-events-none disabled:text-ink-subtle disabled:opacity-50";

export function Stepper({ value, min, max, onChange, decreaseLabel, increaseLabel, disabled = false, className }: StepperProps) {
  return (
    <div className={cn("inline-flex w-fit items-center rounded-full border border-line-strong bg-surface in-[.m-plain]:border-transparent in-[.m-plain]:bg-fill", className)}>
      <button type="button" className={button} aria-label={decreaseLabel} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}><Icon icon={RemoveIcon} size={16} /></button>
      <output aria-live="polite" className="m-tnum min-w-7 text-center font-display text-[17px] font-medium text-ink">{value}</output>
      <button type="button" className={button} aria-label={increaseLabel} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}><Icon icon={AddIcon} size={16} /></button>
    </div>
  );
}
