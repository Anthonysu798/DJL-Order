// How far the order is, as a plain list: what is done, where it is now, what is still to come. An order that ended early
// shows where it stopped. The dots only repeat what the words say.
import { cn } from "@maple/ui";

export interface OrderStep { readonly key: string; readonly label: string }

export function OrderSteps({ steps, current, ended, label }: { readonly steps: readonly OrderStep[]; readonly current: string; readonly ended?: string | undefined; readonly label: string }) {
  const at = Math.max(0, steps.findIndex((s) => s.key === current));
  return (
    <ol aria-label={label} className="mt-8">
      {steps.map((s, i) => {
        const here = i === at;
        const over = here && ended !== undefined;
        return (
          <li key={s.key} aria-current={here && !over ? "step" : undefined} className="relative flex items-center gap-4 pb-5 last:pb-0">
            {i < steps.length - 1 ? <span aria-hidden className={cn("absolute top-[18px] -bottom-1 left-[5.5px] w-px", i < at ? "bg-ink" : "bg-line-strong")} /> : null}
            <span aria-hidden className={cn("size-3 shrink-0 rounded-full border transition-colors duration-200",
              over ? "border-danger bg-danger" : here ? "border-[var(--m-button)] bg-[var(--m-button)]" : i < at ? "border-ink bg-ink" : "border-field bg-surface")} />
            <span className={cn("text-[15px] leading-[22px]", over ? "font-medium text-danger" : here ? "font-medium text-ink" : i < at ? "text-ink-muted" : "text-ink-subtle")}>{over ? ended : s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
