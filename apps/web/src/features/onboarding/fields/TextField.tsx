// A labelled field for setup: the label, "Optional" where it is, the control, then one line under it. That line is the
// problem in red with a sign, or the hint. A right answer gets a tick. Never the browser's own bubble (the form is noValidate).
"use client";
import { useT } from "@maple/i18n";
import { AlertIcon, cx, Icon, TickIcon } from "@maple/ui";
import type { InputHTMLAttributes, ReactNode } from "react";

const CONTROL = "min-h-12 w-full rounded-sm border bg-surface px-3.5 text-[15px] text-ink placeholder:text-ink-subtle transition-[border-color] duration-150";

export function FieldLabel({ htmlFor, optional = false, children }: { readonly htmlFor: string; readonly optional?: boolean; readonly children: ReactNode }) {
  const t = useT();
  return (
    <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-3 text-sm font-medium text-ink">
      <span>{children}</span>
      {optional ? <span className="text-[13px] font-normal text-ink-subtle">{t("onboarding.optional")}</span> : null}
    </label>
  );
}

/** The line under a control. A problem is announced when it appears. */
export function FieldNote({ id, error, hint }: { readonly id: string; readonly error?: string | undefined; readonly hint?: ReactNode }) {
  if (error) return <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-sm leading-snug font-medium text-danger"><Icon icon={AlertIcon} size={16} className="mt-px shrink-0" /><span className="min-w-0">{error}</span></p>;
  return hint ? <p id={`${id}-hint`} className="text-sm leading-snug text-ink-subtle">{hint}</p> : null;
}

export const describedBy = (id: string, error: string | undefined, hint: ReactNode): string | undefined => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className"> {
  readonly id: string;
  readonly label: ReactNode;
  readonly optional?: boolean;
  readonly hint?: ReactNode;
  readonly error?: string | undefined;
  /** Looked at and right: shows a tick at the end of the field. */
  readonly ok?: boolean;
  readonly className?: string;
  readonly inputClassName?: string;
}

export function TextField({ id, label, optional = false, hint, error, ok = false, className, inputClassName, ...input }: TextFieldProps) {
  const sign = error ? AlertIcon : ok && String(input.value ?? "") !== "" ? TickIcon : null;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <FieldLabel htmlFor={id} optional={optional}>{label}</FieldLabel>
      <div className="relative">
        <input id={id} aria-invalid={error ? true : undefined} aria-required={optional ? undefined : true} aria-describedby={describedBy(id, error, hint)}
          className={cx(CONTROL, sign && "pe-11", error ? "" : "border-field hover:border-ink-subtle", inputClassName)} {...input} />
        {sign ? <Icon icon={sign} size={18} strokeWidth={2} className={cx("pointer-events-none absolute top-1/2 end-3.5 -translate-y-1/2", error ? "text-danger" : "text-success")} /> : null}
      </div>
      <FieldNote id={id} error={error} hint={hint} />
    </div>
  );
}

export const controlClass = (error?: string) => cx(CONTROL, error ? "" : "border-field hover:border-ink-subtle");
