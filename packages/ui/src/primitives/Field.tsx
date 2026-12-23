// Labelled text input: visible label, hint and error wired with aria-describedby (WCAG 2.2: 1.3.1, 3.3.1, 3.3.2).
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn as cx } from "./cx.ts";

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  readonly inputClassName?: string;
}

export function Field({ label, hint, error, className, inputClassName, ...input }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={[errorId, hintId].filter(Boolean).join(" ") || undefined}
        className={cx(
          "min-h-11 rounded-sm border bg-surface px-3 text-[15px] text-ink placeholder:text-ink-subtle",
          "transition-[border-color,box-shadow] duration-100 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[color-mix(in_srgb,var(--m-accent)_22%,transparent)]",
          error ? "border-danger" : "border-field hover:border-ink-subtle",
          inputClassName,
        )}
        {...input}
      />
      {error ? <p id={errorId} className="text-sm text-danger">{error}</p> : null}
      {hint ? <p id={hintId} className="text-sm text-ink-subtle">{hint}</p> : null}
    </div>
  );
}
