// Choices drawn as cards. The real radio button or checkbox covers its whole card, unseen, so the keyboard, screen readers and forms treat them as
// what they are. The chosen card is edged in black on a yellow tint, and carries its dot or tick: colour never speaks alone.
"use client";
import { cx, Icon, TickIcon } from "@maple/ui";
import type { ReactNode } from "react";
import { FieldNote } from "./TextField.tsx";

const CARD = "relative flex min-h-12 cursor-pointer items-start gap-3 rounded-sm border px-3.5 py-3 text-[15px] text-ink transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink has-[:disabled]:cursor-default has-[:disabled]:opacity-60";
const ON = "has-[:checked]:border-ink has-[:checked]:bg-[#ffd02e]/25 has-[:checked]:shadow-[inset_0_0_0_1px_var(--m-ink)]";

export interface ChoiceOption<V extends string> { readonly value: V; readonly title: ReactNode; readonly hint?: ReactNode }

/** One of a few: radio buttons as a row of cards. */
export function ChoiceCards<V extends string>({ name, legend, options, value, onChange, disabled = false }: {
  readonly name: string; readonly legend: ReactNode; readonly options: readonly ChoiceOption<V>[]; readonly value: V; readonly onChange: (value: V) => void; readonly disabled?: boolean;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-ink">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {options.map((o) => (
          <label key={o.value} className={cx(CARD, ON, "border-field hover:border-ink-subtle")}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} disabled={disabled} onChange={() => { onChange(o.value); }} className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default" />
            <span aria-hidden className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-field bg-surface peer-checked:border-ink peer-checked:bg-ink"><span className="size-2 rounded-full bg-surface" /></span>
            <span className="min-w-0"><span className="block font-medium">{o.title}</span>{o.hint ? <span className="mt-0.5 block text-sm text-ink-subtle">{o.hint}</span> : null}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A yes or no, as one card. Never ticked beforehand where it means consent (AGENTS §5). */
export function CheckCard({ id, checked, onChange, title, hint, error, disabled = false, onLeave }: {
  readonly id: string; readonly checked: boolean; readonly onChange: (checked: boolean) => void; readonly title: ReactNode; readonly hint?: ReactNode;
  readonly error?: string | undefined; readonly disabled?: boolean; readonly onLeave?: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className={cx(CARD, ON, error ? "border-danger shadow-[inset_0_0_0_1px_var(--m-danger)]" : "border-field hover:border-ink-subtle")}>
        <input id={id} type="checkbox" checked={checked} disabled={disabled} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onChange={(e) => { onChange(e.target.checked); }} onBlur={onLeave} className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default" />
        <span aria-hidden className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] border border-field bg-surface text-surface peer-checked:border-ink peer-checked:bg-ink"><Icon icon={TickIcon} size={16} strokeWidth={2.4} /></span>
        <span className="min-w-0"><span className="block font-medium">{title}</span>{hint ? <span id={`${id}-hint`} className="mt-0.5 block text-sm text-ink-subtle">{hint}</span> : null}</span>
      </label>
      <FieldNote id={id} error={error} />
    </div>
  );
}
