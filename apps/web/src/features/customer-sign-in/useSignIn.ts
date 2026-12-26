// Runs the sign-in flow: asks for codes, checks them, finishes a new account and leaves for `next`.
// Leaving is a full page load, so the frame of the next page reads the new session from the start.
"use client";
import { useLocale } from "@maple/i18n";
import { useReducer } from "react";
import { signInApi, type VerifyResult } from "./signInApi.ts";
import { CODE_LENGTH, codeDigits } from "./signInFields.ts";
import { codeOpen, flowReducer, START, type Flow, type FlowEvent } from "./signInFlow.ts";

/** How long "Code confirmed" stays before the page leaves, and how long a wrong code stays in the boxes. */
const CONFIRMED_MS = 700;
const WRONG_MS = 700;

export interface SignIn {
  readonly flow: Flow;
  /** Ask for a code at this address (the first one, or a new one from the code step). */
  readonly send: (email: string) => void;
  /** What was typed or pasted into the code field; six digits are checked at once. */
  readonly enter: (text: string) => void;
  /** Check the six digits again after a lost connection. */
  readonly retry: () => void;
  readonly back: () => void;
  readonly name: (change: { readonly first?: string; readonly last?: string; readonly offers?: boolean }) => void;
  readonly create: () => void;
  /** Where sign-in is heading: the link to follow when the page did not leave by itself. */
  readonly next: string;
}

const goTo = (path: string): void => window.location.assign(path);

function answerOf(challengeId: string, r: Exclude<VerifyResult, { readonly kind: "signedIn" }>): FlowEvent {
  return r.kind === "problem" ? { type: "failed", challengeId, problem: r.problem } : { type: r.kind, challengeId };
}

export function useSignIn({ next, go = goTo }: { readonly next: string; readonly go?: (path: string) => void }): SignIn {
  const locale = useLocale();
  const [flow, dispatch] = useReducer(flowReducer, START);

  async function send(email: string) {
    if (flow.sending || flow.done) return;
    dispatch({ type: "send" });
    const r = await signInApi.start(email, locale);
    dispatch(r.ok ? { type: "sent", email, challengeId: r.challengeId, at: Date.now() } : { type: "sendFailed", problem: r.problem });
  }

  async function check(code: string) {
    const { challengeId, email } = flow;
    if (!challengeId || code.length !== CODE_LENGTH) return;
    dispatch({ type: "check" });
    const r = await signInApi.verify({ challengeId, code, email, locale });
    if (r.kind === "signedIn") {
      dispatch({ type: "signedIn", challengeId });
      window.setTimeout(() => go(next), CONFIRMED_MS);
      return;
    }
    dispatch(answerOf(challengeId, r));
    if (r.kind === "wrong") window.setTimeout(() => dispatch({ type: "cleared", challengeId }), WRONG_MS);
  }

  function enter(text: string) {
    if (!codeOpen(flow) || flow.sending) return;
    const code = codeDigits(text);
    dispatch({ type: "typed", code });
    if (code.length === CODE_LENGTH) void check(code);
  }

  async function create() {
    const { challengeId, email, code, first, last, offers } = flow;
    if (!challengeId || flow.creating || flow.done) return;
    dispatch({ type: "create" });
    const r = await signInApi.verify({ challengeId, code, email, locale, names: { first, last } });
    if (r.kind !== "signedIn") {
      dispatch(answerOf(challengeId, r));
      if (r.kind === "wrong") window.setTimeout(() => dispatch({ type: "cleared", challengeId }), WRONG_MS);
      return;
    }
    dispatch({ type: "signedIn", challengeId });
    // Asked only now: the choice belongs to an account, and the account exists from this moment.
    if (offers && !(await signInApi.allowOffers(locale))) return dispatch({ type: "offersUnsaved" });
    go(next);
  }

  return {
    flow,
    send: (email) => void send(email),
    enter,
    retry: () => void check(flow.code),
    back: () => dispatch({ type: "back" }),
    name: (change) => dispatch({ type: "named", ...change }),
    create: () => void create(),
    next,
  };
}
