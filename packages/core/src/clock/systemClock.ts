// The one real clock (AGENTS §7). Domain code receives a Clock; only the composition roots construct this one.
import type { Clock } from "@maple/domain";

export const systemClock: Clock = {
  now: () => new Date(),
};
