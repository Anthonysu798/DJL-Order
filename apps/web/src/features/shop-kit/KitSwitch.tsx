// On or off, applied at once (the design's .sw). A real button with role="switch": Space and Enter work by themselves.
// Give it `label` when no visible text names it, or `labelledBy` with the id of the text beside it.
import type { ButtonHTMLAttributes } from "react";

export interface KitSwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "onClick" | "role" | "type" | "aria-checked"> {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label?: string;
  readonly labelledBy?: string;
}

export function KitSwitch({ checked, onChange, label, labelledBy, className, ...rest }: KitSwitchProps) {
  // What the caller adds comes first, so it cannot undo the role or the toggle.
  return <button {...rest} type="button" role="switch" aria-checked={checked} aria-label={label} aria-labelledby={labelledBy} className={className ? `sw ${className}` : "sw"} onClick={() => onChange(!checked)} />;
}
