// The three steps of customer sign-in as one state and the events that move it: email → code → (new people only) name.
// Pure, so every turn can be tested without a browser. Answers that arrive late for a code that is no longer the
// current one (somebody went back, or asked for a new code meanwhile) are dropped.
import type { Problem } from "./signInApi.ts";
import { CODE_LENGTH } from "./signInFields.ts";

export type Step = "email" | "code" | "details";
/** `bad`: the last code was wrong. `expired`: this code can no longer be used (10 minutes, or 5 wrong tries). */
export type CodeStatus = "idle" | "checking" | "ok" | "bad" | "expired";

export interface Flow {
  readonly step: Step;
  /** The address the current code was sent to. */
  readonly email: string;
  readonly challengeId: string | null;
  readonly code: string;
  readonly status: CodeStatus;
  /** The last change to the code added a digit (the newest box pops). */
  readonly grew: boolean;
  /** Wrong tries on the current code. */
  readonly wrong: number;
  /** A code is being asked for (the first one, or a new one). */
  readonly sending: boolean;
  /** The current code is a new one that was asked for from the code step. */
  readonly resent: boolean;
  /** When the current code was sent (ms): the wait before another one counts from here. */
  readonly sentAt: number;
  readonly first: string;
  readonly last: string;
  /** Offers by email: an express choice, never on unless the person turned it on (CASL). */
  readonly offers: boolean;
  readonly creating: boolean;
  /** Signed in: the page is about to leave. */
  readonly done: boolean;
  /** The account exists, but the yes to offers could not be saved. */
  readonly offersUnsaved: boolean;
  /** What stopped the step on screen. */
  readonly problem: Problem | null;
}

export const START: Flow = {
  step: "email", email: "", challengeId: null, code: "", status: "idle", grew: false, wrong: 0, sending: false, resent: false, sentAt: 0,
  first: "", last: "", offers: false, creating: false, done: false, offersUnsaved: false, problem: null,
};

export type FlowEvent =
  | { readonly type: "send" }
  | { readonly type: "sent"; readonly email: string; readonly challengeId: string; readonly at: number }
  | { readonly type: "sendFailed"; readonly problem: Problem }
  | { readonly type: "typed"; readonly code: string }
  | { readonly type: "check" }
  | { readonly type: "signedIn"; readonly challengeId: string }
  | { readonly type: "nameNeeded"; readonly challengeId: string }
  | { readonly type: "wrong"; readonly challengeId: string }
  | { readonly type: "cleared"; readonly challengeId: string }
  | { readonly type: "expired"; readonly challengeId: string }
  | { readonly type: "failed"; readonly challengeId: string; readonly problem: Problem }
  | { readonly type: "back" }
  | { readonly type: "named"; readonly first?: string; readonly last?: string; readonly offers?: boolean }
  | { readonly type: "create" }
  | { readonly type: "offersUnsaved" };

/** The code can be typed: not while it is checked, after it was right, or once it has expired. */
export const codeOpen = (flow: Flow): boolean => flow.step === "code" && (flow.status === "idle" || flow.status === "bad");

/** What comes back from checking a code. Each names the code it answers. */
type Answer = Extract<FlowEvent, { readonly type: "signedIn" | "nameNeeded" | "wrong" | "cleared" | "expired" | "failed" }>;

function onAnswer(flow: Flow, event: Answer): Flow {
  if (event.challengeId !== flow.challengeId || flow.done) return flow; // an answer for a code that is no longer current
  switch (event.type) {
    case "signedIn": return { ...flow, status: "ok", done: true, problem: null };
    // The code was right and the address is new: the same code finishes the account once there is a name.
    case "nameNeeded": return { ...flow, step: "details", status: "ok", creating: false, problem: null };
    case "wrong": return { ...flow, step: "code", status: "bad", wrong: flow.wrong + 1, grew: false, creating: false, problem: null };
    case "cleared": return flow.status === "bad" ? { ...flow, code: "", grew: false } : flow;
    case "expired": return { ...flow, step: "code", status: "expired", code: "", grew: false, creating: false, resent: false, problem: null };
    case "failed": return { ...flow, status: flow.step === "code" ? "idle" : flow.status, creating: false, problem: event.problem };
  }
}

export function flowReducer(flow: Flow, event: FlowEvent): Flow {
  switch (event.type) {
    case "send": return flow.sending || flow.done ? flow : { ...flow, sending: true, problem: null };
    case "sent":
      if (!flow.sending) return flow; // they went back while the code was on its way
      return { ...flow, step: "code", email: event.email, challengeId: event.challengeId, code: "", status: "idle", grew: false, wrong: 0, sending: false,
        resent: flow.step === "code", sentAt: event.at, creating: false, problem: null };
    case "sendFailed": return flow.sending ? { ...flow, sending: false, problem: event.problem } : flow;
    case "typed":
      if (!codeOpen(flow) || flow.sending) return flow;
      return { ...flow, code: event.code, status: "idle", grew: event.code.length > flow.code.length, resent: false, problem: null };
    case "check":
      return codeOpen(flow) && flow.challengeId && flow.code.length === CODE_LENGTH ? { ...flow, status: "checking", problem: null } : flow;
    case "back":
      return flow.done ? flow : { ...flow, step: "email", challengeId: null, code: "", status: "idle", grew: false, wrong: 0, sending: false, resent: false, creating: false, problem: null };
    case "named":
      return { ...flow, first: event.first ?? flow.first, last: event.last ?? flow.last, offers: event.offers ?? flow.offers, problem: flow.step === "details" ? null : flow.problem };
    case "create":
      return flow.step === "details" && flow.challengeId && !flow.creating && !flow.done ? { ...flow, creating: true, problem: null } : flow;
    case "offersUnsaved": return { ...flow, offersUnsaved: true };
    default: return onAnswer(flow, event);
  }
}
