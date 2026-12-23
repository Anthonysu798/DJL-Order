// Labelled multi-line text, same look as Field.
"use client";
import { useId } from "react";

export function TextArea({ label, hint, value, max, onChange }: { readonly label: string; readonly hint: string; readonly value: string; readonly max: number; readonly onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
      <textarea id={id} rows={3} maxLength={max} value={value} aria-describedby={`${id}-hint`} onChange={(e) => onChange(e.target.value)}
        className="rounded-sm border border-field bg-surface px-3 py-2.5 text-[15px] text-ink hover:border-line-strong focus-visible:border-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[color-mix(in_srgb,var(--m-ink)_12%,transparent)]" />
      <p id={`${id}-hint`} className="text-sm text-ink-subtle">{hint}</p>
    </div>
  );
}
