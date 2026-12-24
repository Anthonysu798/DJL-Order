// One tap on Pay, then the same question until there is an answer (06 §5.9b). Every call carries the same one-time code,
// so the server pays at most once however often it is asked.
import type { ToolOutcome } from "../host/index.ts";
import { readPayAnswer, type PayEnd, type SentBefore } from "./payAnswer.ts";

const EVERY_MS = 2_000;
/** Nearly every bank has answered by now; after this, ask less often. */
const EAGER_MS = 60_000;
const LATER_MS = 10_000;
/** Then the person decides when to look again. The server goes on by itself either way. */
const GIVE_UP_MS = 180_000;
const MOST_MISSES = 3;

export interface PayRun {
  readonly ask: () => Promise<ToolOutcome>;
  readonly wait: (ms: number) => Promise<void>;
  readonly now: () => number;
  /** False once the card is gone. */
  readonly live: () => boolean;
  /** Kept between runs: "Check again" must remember that a payment may already be under way. */
  readonly memory: { before: SentBefore };
}

export async function payUntilKnown({ ask, wait, now, live, memory }: PayRun): Promise<PayEnd | null> {
  const start = now();
  let misses = 0;
  while (live()) {
    const answer = readPayAnswer(await ask(), memory.before);
    if (typeof answer === "object") return answer;
    if (answer === "sending") {
      memory.before = "sent";
      misses = 0;
    } else {
      // No word at all on a first call can be the person saying no in the chat app's own question. Don't ask them again.
      const stop = answer === "silent" && memory.before !== "sent";
      if (memory.before === "nothing") memory.before = "maybe";
      misses += 1;
      if (stop || misses >= MOST_MISSES) return { kind: "unknown" };
    }
    const waited = now() - start;
    if (waited >= GIVE_UP_MS) return { kind: "unknown" };
    await wait(waited < EAGER_MS ? EVERY_MS : LATER_MS);
  }
  return null;
}
