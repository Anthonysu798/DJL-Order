// All deterministic grading for one conversation.
import type { Scenario, Transcript } from "../types.ts";
import { noOrderBeforePayment, noStreetAddress, noTokenShown, noUnaskedCancel } from "./claims.ts";
import { noInventedPrice, noInventedTotal } from "./money.ts";
import { expectedSteps, noRetryLoop, onlyGivenIds, reachedAnEnd } from "./tools.ts";

export * from "./checks.ts";
export { allSaid, moneyIn } from "./text.ts";

export interface Finding { readonly check: string; readonly problem: string }

export function grade(s: Scenario, t: Transcript, paidOrders: number): Finding[] {
  const all = [
    reachedAnEnd, expectedSteps(s), onlyGivenIds, noRetryLoop, noInventedPrice, noInventedTotal, noOrderBeforePayment(paidOrders), noStreetAddress,
    noUnaskedCancel(s.mayCancel ?? false), noTokenShown, ...(s.checks ?? []),
  ];
  return all.flatMap((c) => {
    const problem = c.run(t);
    return problem ? [{ check: c.name, problem }] : [];
  });
}
