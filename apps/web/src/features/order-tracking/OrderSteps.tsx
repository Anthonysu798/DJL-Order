// How far the order is, as a list of stops: what is done, where it is now, what is still to come. An order that ended
// early shows where it stopped, in red. The round marks only repeat what the words say. The stops are the ones the
// tracking API has (trackingModel.ts): there is no time per stop, so none is shown.
import { Cancel01Icon, ChefHatIcon, Icon, PackageDeliveredIcon, Scooter01Icon, SentIcon, ShoppingBag01Icon, type IconGlyph } from "@maple/ui";
import type { StepState } from "./stageLook.ts";
import type { StopKey } from "./trackingModel.ts";

export interface OrderStep { readonly key: StopKey; readonly label: string; readonly state: StepState }

const MARK: Record<StopKey, IconGlyph> = {
  new: SentIcon, preparing: ChefHatIcon, ready: ShoppingBag01Icon, pickedUp: PackageDeliveredIcon, onTheWay: Scooter01Icon, delivered: PackageDeliveredIcon,
};

export interface OrderStepsProps {
  readonly steps: readonly OrderStep[];
  readonly current: StopKey;
  /** Said in place of the stop's own name where the order ended early. */
  readonly ended?: string | undefined;
  /** Under the stop the order is at. */
  readonly now: string;
  readonly label: string;
}

export function OrderSteps({ steps, current, ended, now, label }: OrderStepsProps) {
  return (
    <ol aria-label={label} className="pg">
      {steps.map((s) => {
        const over = s.state === "end";
        return (
          <li key={s.key} aria-current={s.key === current && !over ? "step" : undefined} className={`pg-s ${s.state}`}>
            <span className="pg-n" aria-hidden><Icon icon={over ? Cancel01Icon : MARK[s.key]} /></span>
            <span className="pg-l">{over && ended !== undefined ? ended : s.label}</span>
            <span className="pg-t">{s.state === "now" ? now : null}</span>
          </li>
        );
      })}
    </ol>
  );
}
