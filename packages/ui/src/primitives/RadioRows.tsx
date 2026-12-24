// One of several, on Radix RadioGroup (shadcn/ui): full rows that share one frame, or short segments side by side.
"use client";
import { RadioGroup } from "radix-ui";
import { useId, type ReactNode } from "react";
import { cn } from "./cx.ts";

export interface RadioRow<V extends string> { readonly value: V; readonly label: ReactNode; readonly note?: ReactNode; readonly lead?: ReactNode }

interface Props<V extends string> {
  readonly label: string;
  readonly hideLabel?: boolean;
  readonly rows: readonly RadioRow<V>[];
  readonly value: V | null;
  readonly onChange: (value: V) => void;
  readonly disabled?: boolean;
}

export function RadioRows<V extends string>({ label, hideLabel = false, rows, value, onChange, disabled }: Props<V>) {
  const id = useId();
  return (
    <div>
      <p id={id} className={hideLabel ? "sr-only" : "mb-2 text-sm font-medium text-ink"}>{label}</p>
      <RadioGroup.Root aria-labelledby={id} value={value ?? ""} disabled={disabled} className="divide-y divide-line rounded-sm border border-field"
        onValueChange={(v) => { const hit = rows.find((r) => r.value === v); if (hit) onChange(hit.value); }}>
        {rows.map((r) => (
          <label key={r.value} htmlFor={`${id}-${r.value}`} className="flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2.5">
            <RadioGroup.Item id={`${id}-${r.value}`} value={r.value}
              className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full border border-field bg-surface transition-colors duration-150 hover:border-ink focus-visible:rounded-full data-[state=checked]:border-ink data-[state=checked]:bg-ink disabled:opacity-50">
              <RadioGroup.Indicator className="size-2 rounded-full bg-surface" />
            </RadioGroup.Item>
            {r.lead}
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] text-ink">{r.label}</span>
              {r.note ? <span className="block text-sm text-ink-subtle">{r.note}</span> : null}
            </span>
          </label>
        ))}
      </RadioGroup.Root>
    </div>
  );
}

/** Few short answers in one joined strip (a tip): equal widths, the chosen one filled with ink. */
export function ChoiceSegments<V extends string>({ label, rows, value, onChange, disabled }: Props<V>) {
  return (
    <RadioGroup.Root aria-label={label} orientation="horizontal" value={value ?? ""} disabled={disabled} className="flex divide-x divide-field rounded-sm border border-field"
      onValueChange={(v) => { const hit = rows.find((r) => r.value === v); if (hit) onChange(hit.value); }}>
      {rows.map((r) => (
        <RadioGroup.Item key={r.value} value={r.value}
          className={cn("m-tnum min-h-11 min-w-0 flex-1 px-1 text-[15px] text-ink transition-colors duration-150 first:rounded-l-[7px] last:rounded-r-[7px] hover:bg-sunken focus-visible:z-10 disabled:opacity-50",
            "data-[state=checked]:bg-ink data-[state=checked]:font-medium data-[state=checked]:text-surface")}>
          {r.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
