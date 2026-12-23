// Table-driven state machines (specs/01 §4): a transition not in the table is rejected with INVALID_TRANSITION.
import { DomainError } from "../errors.ts";

export interface Machine<S extends string> {
  readonly name: string;
  readonly states: readonly S[];
  readonly edges: Readonly<Record<S, readonly S[]>>;
}

export function defineMachine<S extends string>(name: string, edges: Record<S, readonly S[]>): Machine<S> {
  const states = Object.keys(edges) as S[];
  for (const from of states) {
    for (const to of edges[from]) {
      if (!states.includes(to)) throw new Error(`${name}: edge ${from} → ${to} targets an unknown state`);
      if (to === from) throw new Error(`${name}: self-loop ${from} → ${to}; a no-op is not a transition`);
    }
  }
  return { name, states, edges };
}

export function canTransition<S extends string>(machine: Machine<S>, from: S, to: S): boolean {
  return machine.edges[from]?.includes(to) ?? false;
}

export function assertTransition<S extends string>(machine: Machine<S>, from: S, to: S, why = "not allowed"): S {
  if (!canTransition(machine, from, to)) {
    throw new DomainError("INVALID_TRANSITION", `${machine.name}: ${from} → ${to} ${why}`, { machine: machine.name, from, to });
  }
  return to;
}

export function isTerminal<S extends string>(machine: Machine<S>, state: S): boolean {
  return machine.edges[state].length === 0;
}

export function refuseTransition(machine: string, from: string, to: string, why: string): never {
  throw new DomainError("INVALID_TRANSITION", `${machine}: ${from} → ${to}: ${why}`, { machine, from, to });
}
