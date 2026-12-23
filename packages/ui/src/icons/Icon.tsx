// Single icon wrapper: decorative by default (aria-hidden); pass `label` when the icon stands alone.
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

export type IconGlyph = IconSvgElement;

export interface IconProps {
  readonly icon: IconGlyph;
  readonly size?: number;
  readonly label?: string;
  readonly className?: string;
  readonly strokeWidth?: number;
}

export function Icon({ icon, size = 18, label, className, strokeWidth = 1.6 }: IconProps) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      color="currentColor"
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
    />
  );
}
