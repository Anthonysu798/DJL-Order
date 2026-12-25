// A text field with the label inside it (the design's .fw > label.fl): the label floats up when the field has the focus
// or a value. The error or the hint sits under it and is wired to the input (WCAG 1.3.1, 3.3.1). The float needs a
// placeholder to tell an empty field from a filled one, so one is always set: the example you pass, or a space.
import { AlertCircleIcon, Icon } from "@maple/ui";
import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from "react";

export interface KitFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "prefix"> {
  readonly label: ReactNode;
  /** Shown in red under the field; marks the input invalid. */
  readonly error?: ReactNode;
  /** Shown under the field while there is no error. */
  readonly hint?: ReactNode;
  /** Fixed text before the value, such as "+1". */
  readonly prefix?: string;
  /** Something at the end of the field, inside it (a tick, a "Show" button). */
  readonly end?: ReactNode;
  readonly ref?: Ref<HTMLInputElement>;
}

export function KitField({ label, error, hint, prefix, end, className, placeholder, ref, ...input }: KitFieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const look = ["fl", prefix ? "pre" : "", error ? "bad" : ""].filter(Boolean).join(" ");
  return (
    <div className={className ? `fw ${className}` : "fw"}>
      <label className={look}>
        {prefix ? <span className="fl-p" aria-hidden="true">{prefix}</span> : null}
        <input ref={ref} id={id} placeholder={placeholder || " "} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? noteId : undefined} {...input} />
        <span className="fl-l">{label}</span>
        {end}
      </label>
      <div id={noteId}>
        {error ? <p className="err" role="alert"><Icon icon={AlertCircleIcon} className="i s" />{error}</p> : hint ? <p className="hint">{hint}</p> : null}
      </div>
    </div>
  );
}
