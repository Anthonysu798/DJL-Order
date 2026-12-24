// Labelled text input: visible label, hint and error wired with aria-describedby (WCAG 2.2: 1.3.1, 3.3.1, 3.3.2).
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconGlyph } from "../icons/index.ts";
import { cn as cx } from "./cx.ts";

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  readonly inputClassName?: string;
  /** At the start of the field. With one, the field is a grey plate without an edge: the icon shows where it is. */
  readonly icon?: IconGlyph;
}

export function Field({ label, hint, error, className, inputClassName, icon, ...input }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
      <div className={icon ? "relative" : "contents"}>
        {icon ? <Icon icon={icon} size={20} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink" /> : null}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errorId, hintId].filter(Boolean).join(" ") || undefined}
          className={cx(
            "min-h-12 rounded-sm border bg-surface px-3.5 text-[15px] text-ink placeholder:text-ink-subtle",
            "transition-[border-color] duration-150",
            error ? "" : icon ? "border-transparent bg-fill hover:bg-fill-hover" : "border-field hover:border-ink-subtle",
            icon && "w-full pl-11",
            inputClassName,
          )}
          {...input}
        />
      </div>
      {error ? <FieldFault id={errorId}>{error}</FieldFault> : null}
      {hint ? <p id={hintId} className="text-sm text-ink-subtle">{hint}</p> : null}
    </div>
  );
}

/** What is wrong with a field, right under it. The field itself carries aria-invalid, which draws the red line. */
export function FieldFault({ id, children }: { readonly id?: string | undefined; readonly children: ReactNode }) {
  return <p id={id} className="m-fault"><span className="min-w-0">{children}</span></p>;
}
