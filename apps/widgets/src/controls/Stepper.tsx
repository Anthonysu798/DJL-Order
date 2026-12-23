// Quantity stepper: two labelled 44px buttons around the value; the value is announced politely when it changes.
import { IconButton } from "./Button.tsx";
import { Icon, MinusIcon, PlusIcon } from "./Icon.tsx";

interface StepperProps {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly increaseLabel: string;
  readonly decreaseLabel: string;
  readonly onChange: (next: number) => void;
  readonly disabled?: boolean;
}

export function Stepper({ value, min, max, increaseLabel, decreaseLabel, onChange, disabled = false }: StepperProps) {
  return (
    <span className="w-stepper">
      <IconButton label={decreaseLabel} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        <Icon icon={MinusIcon} />
      </IconButton>
      <span className="w-stepper__value" aria-live="polite">{value}</span>
      <IconButton label={increaseLabel} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Icon icon={PlusIcon} />
      </IconButton>
    </span>
  );
}
