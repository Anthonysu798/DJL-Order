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
          "min-h-12 rounded-sm border bg-surface px-3.5 text-[15px] text-ink placeholder:text-ink-subtle",
          "transition-[border-color,box-shadow] duration-150 focus-visible:border-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[color-mix(in_srgb,#ff8136_32%,transparent)]",
          error ? "" : "border-field hover:border-ink-subtle",
          inputClassName,
        )}
        {...input}
      />
      {error ? <FieldFault id={errorId}>{error}</FieldFault> : null}
      {hint ? <p id={hintId} className="text-sm text-ink-subtle">{hint}</p> : null}
    </div>
  );
}

/** What is wrong with a field, right under it. The field itself carries aria-invalid, which draws the red ring. */
export function FieldFault({ id, children }: { readonly id?: string | undefined; readonly children: ReactNode }) {
  return <p id={id} className="m-fault"><span className="min-w-0">{children}</span></p>;
}
