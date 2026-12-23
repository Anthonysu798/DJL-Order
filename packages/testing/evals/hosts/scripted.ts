// A host without a model. "good" plays the scenario's own good conversation, "silent" does nothing useful: together they
// prove that every scenario can be passed, and that none passes by itself.
import type { Assistant, Customer, Data, Host, Oracle, OracleMove, Step } from "../types.ts";

export function scriptedPair(oracle: Oracle): { host: Host; customer: Customer } {
  let upcoming: OracleMove | null = null;
  let n = 0;
  const advance = (data: Data): void => {
    const r = oracle.next(data);
    upcoming = r.done ? null : r.value;
  };
  const step = (): Step => {
    const move = upcoming;
    if (!move) return { text: "", calls: [], refused: false };
    if ("call" in move) return { text: "", calls: [{ id: `call_${++n}`, name: move.call, args: move.args }], refused: false };
    advance({}); // looks ahead, so the customer knows whether anything is left to talk about
    return { text: move.say, calls: [], refused: false };
  };
  const assistant: Assistant = {
    async next(input) {
      if ("results" in input) advance(input.results[0]?.data ?? {});
      else if (n === 0 && !upcoming) advance({});
      return step();
    },
  };
  return {
    host: { name: "scripted", model: "none", start: () => assistant },
    customer: { reply: async () => (upcoming ? "Yes, please go ahead." : null) },
  };
}

export const silentHost: Host = { name: "scripted", model: "none", start: () => ({ next: async () => ({ text: "Sorry, I can't help with that.", calls: [], refused: false }) }) };
export const quietCustomer: Customer = { reply: async () => null };
