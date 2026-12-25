// How many (the design's .qs): two round buttons around the number, which ticks up when it changes. A button at its limit
// is marked aria-disabled instead of disabled, so the keyboard focus stays where it is when the last step is taken.
"use client";
import { Icon, MinusSignIcon, PlusSignIcon } from "@maple/ui";

interface Props {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (next: number) => void;
  /** They name the thing being counted ("One more Pearls"). */
  readonly decreaseLabel: string;
  readonly increaseLabel: string;
  /** Names the pair when nothing around it does (the dish's own quantity). */
  readonly groupLabel?: string;
  readonly disabled?: boolean;
  /** The smaller one, beside an option that can be taken more than once. */
  readonly small?: boolean;
}

/** A short tap under the finger where the phone allows it; nothing happens elsewhere. */
function buzz(): void {
  try { if ("vibrate" in navigator) navigator.vibrate(8); } catch { /* a page is not always allowed to */ }
}

export function DishQty({ value, min, max, onChange, decreaseLabel, increaseLabel, groupLabel, disabled = false, small = false }: Props) {
  const atMin = value <= min;
  const atMax = value >= max;
  const step = (by: 1 | -1, stopped: boolean) => {
    if (stopped || disabled) return;
    buzz();
    onChange(value + by);
  };
  return (
    <div className={small ? "dish-qs sm" : "dish-qs"} {...(groupLabel ? { role: "group", "aria-label": groupLabel } : {})}>
      <button type="button" aria-label={decreaseLabel} aria-disabled={atMin || undefined} disabled={disabled} onClick={() => step(-1, atMin)}><Icon icon={MinusSignIcon} size={20} className="i" /></button>
      <output aria-live="polite"><span key={value} className="dish-tk">{value}</span></output>
      <button type="button" aria-label={increaseLabel} aria-disabled={atMax || undefined} disabled={disabled} onClick={() => step(1, atMax)}><Icon icon={PlusSignIcon} size={20} className="i" /></button>
    </div>
  );
}
