// One-of-many chips (prep minutes, extra minutes, reject reasons) on Radix RadioGroup: arrow keys move, the group has
// a visible label, every chip is a 56 px target for the counter tablet (specs/08 §1). Selected = filled with ink.
"use client";
import { RadioGroup } from "radix-ui";
import { useId } from "react";
import { cn } from "./cx.ts";

export interface Choice<V extends string> { readonly value: V; readonly label: string }

export interface ChoiceChipsProps<V extends string> {
  readonly label: string;
  readonly choices: readonly Choice<V>[];
  readonly value: V | null;
  readonly onChange: (value: V) => void;
  readonly layout?: "row" | "list";
  readonly disabled?: boolean;
}

export function ChoiceChips<V extends string>({ label, choices, value, onChange, layout = "row", disabled }: ChoiceChipsProps<V>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-sm font-medium text-ink">{label}</span>
      <RadioGroup.Root aria-labelledby={id} value={value ?? ""} disabled={disabled}
        onValueChange={(v) => { const hit = choices.find((c) => c.value === v); if (hit) onChange(hit.value); }}
        className={cn(layout === "row" ? "flex flex-wrap gap-2" : "flex flex-col gap-2")}>
        {choices.map((c) => (
          <RadioGroup.Item key={c.value} value={c.value}
            className={cn(
              "m-tnum inline-flex min-h-14 items-center m-press rounded-full border bg-surface px-5 text-base font-medium focus-visible:rounded-full in-[.m-plain]:rounded-sm in-[.m-plain]:not-data-[state=checked]:border-transparent in-[.m-plain]:not-data-[state=checked]:bg-fill",
              layout === "row" ? "min-w-20 justify-center" : "w-full justify-start rounded-md text-left whitespace-normal",
              "border-line-strong text-ink hover:border-ink disabled:opacity-50",
              "data-[state=checked]:border-ink data-[state=checked]:bg-ink data-[state=checked]:text-bg",
            )}>
            {c.label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
