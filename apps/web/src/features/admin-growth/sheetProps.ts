// What every part of the page that can change something gets.
import type { AdminGrowth } from "@maple/contracts";

export interface PartProps {
  readonly data: AdminGrowth;
  readonly onChanged: (d: AdminGrowth) => void;
  /** Someone else changed it: read the page again. */
  readonly onStale: () => void;
}
export const MAX_REASON = 200;
