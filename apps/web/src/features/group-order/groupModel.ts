// Pure rules of the friends' page: how often it reads again, and when choosing is possible.
import type { GroupStage, JoinedGroup } from "@maple/contracts";

const WHILE_CHOOSING_MS = 5_000;
/** Ordered: only the ready time can still move. */
const AFTER_ORDER_MS = 30_000;

export function readAgainMs(stage: GroupStage | null): number | null {
  if (stage === null || stage === "NOT_ORDERED") return null;
  return stage === "ORDERED" ? AFTER_ORDER_MS : WHILE_CHOOSING_MS;
}

export const canChoose = (group: Pick<JoinedGroup, "stage">): boolean => group.stage === "OPEN";
