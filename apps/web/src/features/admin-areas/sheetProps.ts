// What every sheet on the places page gets.
import type { Area, AreaList } from "@maple/contracts";

export interface SheetProps {
  readonly area: Area;
  readonly mayOpen: boolean;
  readonly onClose: () => void;
  readonly onChanged: (list: AreaList) => void;
  /** Someone else changed the place: read the list again. */
  readonly onStale: () => void;
}
