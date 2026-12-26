import { describe, expect, it } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { problemOf, verifyOutcome } from "./signInApi.ts";
import { cleanEmail, cleanName, codeDigits, emailProblem, initialsOf, nameMissing, orderLabel, triesLeft, waitClock } from "./signInFields.ts";
import { codeOpen, flowReducer, START, type Flow, type FlowEvent } from "./signInFlow.ts";

const play = (events: readonly FlowEvent[], from: Flow = START): Flow => events.reduce(flowReducer, from);
const sent = (challengeId = "c1", at = 1000): FlowEvent[] => [{ type: "send" }, { type: "sent", email: "a@example.com", challengeId, at }];
const typed = (code: string): FlowEvent[] => [{ type: "typed", code }, { type: "check" }];

describe("the email, the code and the name before they are sent", () => {
  it("accepts a well-formed email and says what is wrong with another", () => {
    expect(emailProblem("")).toBe("empty");
    expect(emailProblem("   ")).toBe("empty");
    for (const bad of ["jordan", "jordan@", "jordan@example", "@example.com", "a b@example.com", "a@b.c", `${"a".repeat(250)}@example.com`]) expect(emailProblem(bad), bad).toBe("format");
    for (const ok of ["jordan@example.com", "j.lee+food@mail.example.ca"]) expect(emailProblem(ok), ok).toBeNull();
    expect(cleanEmail(" jordan @example.com ")).toBe("jordan@example.com");
  });
  it("takes the digits out of whatever was typed or pasted", () => {
    expect(codeDigits("Your code is 482 913")).toBe("482913");
    expect(codeDigits("12345678")).toBe("123456");
    expect(codeDigits("abc")).toBe("");
  });
  it("needs both names and shows the label a restaurant reads", () => {
    expect(nameMissing("  ")).toBe(true);
    expect(nameMissing("Jordan")).toBe(false);
    expect(cleanName("  Mary   Ann ")).toBe("Mary Ann ");
    expect(cleanName("x".repeat(80))).toHaveLength(60);
    expect(orderLabel("Jordan", "Lee")).toBe("Jordan L.");
    expect(orderLabel(" Jordan ", "")).toBe("Jordan");
    expect(orderLabel("", "Lee")).toBe("");
    expect(orderLabel("Émilie", "étienne")).toBe("Émilie É.");
    expect(initialsOf("jordan", "lee")).toBe("JL");
    expect(initialsOf("", "")).toBe("");
  });
  it("counts the wait as a clock and names the tries left only when few remain", () => {
    expect([waitClock(30), waitClock(9), waitClock(0), waitClock(-3), waitClock(75)]).toEqual(["0:30", "0:09", "0:00", "0:00", "1:15"]);
    expect([0, 1, 2, 3, 4, 5].map(triesLeft)).toEqual([null, null, null, 2, 1, null]);
  });
});

describe("how the API's answers are read", () => {
  const failure = (code: string, details: Record<string, unknown> = {}, status = 400) => new ApiFailure(status, code, "x", details);
  it("reads a wrong code, an expired one and a missing name", () => {
    expect(verifyOutcome(failure("OTP_INVALID", { reason: "WRONG_CODE" }), false)).toEqual({ kind: "wrong" });
    expect(verifyOutcome(failure("OTP_INVALID", { reason: "EXPIRED" }), false)).toEqual({ kind: "expired" });
    expect(verifyOutcome(failure("VALIDATION_FAILED", { fields: [{ path: "sign_up", code: "required" }] }), false)).toEqual({ kind: "nameNeeded" });
  });
  it("does not ask for the name again once it was sent", () => {
    expect(verifyOutcome(failure("VALIDATION_FAILED", { fields: [{ path: "sign_up", code: "required" }] }), true)).toEqual({ kind: "problem", problem: { kind: "name" } });
  });
  it("names a wait, a lost connection, and nothing more for the rest", () => {
    expect(problemOf(failure("RATE_LIMITED", { retry_after_s: 900 }, 429))).toEqual({ kind: "rateLimited", minutes: 15 });
    expect(problemOf(failure("RATE_LIMITED", { retry_after_s: 61 }, 429))).toEqual({ kind: "rateLimited", minutes: 2 });
    expect(problemOf(failure("RATE_LIMITED", {}, 429))).toEqual({ kind: "rateLimited", minutes: null });
    expect(problemOf(new ApiFailure(0, "OFFLINE", "x"))).toEqual({ kind: "offline" });
    expect(problemOf(failure("VALIDATION_FAILED", { fields: [{ path: "email", code: "invalid_format" }] }))).toEqual({ kind: "email" });
    expect(problemOf(failure("INTERNAL", {}, 500))).toEqual({ kind: "generic" });
    expect(problemOf(new Error("boom"))).toEqual({ kind: "generic" });
    expect(verifyOutcome(failure("INTERNAL", {}, 500), false)).toEqual({ kind: "problem", problem: { kind: "generic" } });
  });
});

describe("the steps of customer sign-in", () => {
  it("starts on the email with offers off", () => {
    expect(START.step).toBe("email");
    expect(START.offers).toBe(false);
  });
  it("goes to the code once one was sent, whoever the address belongs to", () => {
    const flow = play(sent());
    expect(flow).toMatchObject({ step: "code", email: "a@example.com", challengeId: "c1", code: "", status: "idle", sending: false, resent: false, sentAt: 1000 });
  });
  it("stays on the email and says why when the code could not be sent", () => {
    const flow = play([{ type: "send" }, { type: "sendFailed", problem: { kind: "rateLimited", minutes: 15 } }]);
    expect(flow).toMatchObject({ step: "email", sending: false, problem: { kind: "rateLimited", minutes: 15 } });
  });
  it("checks six digits, and only six", () => {
    const five = play([...sent(), ...typed("12345")]);
    expect(five.status).toBe("idle");
    const six = play([...sent(), ...typed("123456")]);
    expect(six.status).toBe("checking");
    expect(codeOpen(six)).toBe(false);
    expect(play([{ type: "typed", code: "999999" }], six).code).toBe("123456"); // nothing is typed over a code being checked
  });
  it("signs a known address in on the right code", () => {
    const flow = play([...sent(), ...typed("123456"), { type: "signedIn", challengeId: "c1" }]);
    expect(flow).toMatchObject({ step: "code", status: "ok", done: true });
    expect(play([{ type: "back" }], flow).step).toBe("code"); // signed in: nothing moves any more
  });
  it("counts wrong codes, empties the boxes after each, and lets the next one be typed", () => {
    let flow = play([...sent(), ...typed("000000"), { type: "wrong", challengeId: "c1" }]);
    expect(flow).toMatchObject({ status: "bad", wrong: 1, code: "000000" });
    flow = play([{ type: "cleared", challengeId: "c1" }], flow);
    expect(flow).toMatchObject({ status: "bad", code: "" });
    flow = play([{ type: "typed", code: "1" }], flow);
    expect(flow).toMatchObject({ status: "idle", code: "1", grew: true });
    expect(play([{ type: "typed", code: "" }], flow).grew).toBe(false);
  });
  it("locks an expired code until a new one is sent", () => {
    let flow = play([...sent(), ...typed("000000"), { type: "expired", challengeId: "c1" }]);
    expect(flow).toMatchObject({ step: "code", status: "expired", code: "" });
    expect(play([{ type: "typed", code: "1" }], flow).code).toBe("");
    flow = play(sent("c2", 5000), flow);
    expect(flow).toMatchObject({ status: "idle", challengeId: "c2", wrong: 0, resent: true, sentAt: 5000 });
  });
  it("asks somebody new for a name after the right code, and keeps that code to finish with", () => {
    const flow = play([...sent(), ...typed("123456"), { type: "nameNeeded", challengeId: "c1" }]);
    expect(flow).toMatchObject({ step: "details", status: "ok", code: "123456", challengeId: "c1", offers: false });
    const named = play([{ type: "named", first: "Jordan" }, { type: "named", last: "Lee" }, { type: "named", offers: true }, { type: "create" }], flow);
    expect(named).toMatchObject({ first: "Jordan", last: "Lee", offers: true, creating: true });
    expect(play([{ type: "signedIn", challengeId: "c1" }], named)).toMatchObject({ done: true, creating: true });
  });
  it("sends them back for a new code, names kept, when the code expired while they typed their name", () => {
    const flow = play([...sent(), ...typed("123456"), { type: "nameNeeded", challengeId: "c1" }, { type: "named", first: "Jordan", last: "Lee" }, { type: "create" },
      { type: "expired", challengeId: "c1" }]);
    expect(flow).toMatchObject({ step: "code", status: "expired", creating: false, first: "Jordan", last: "Lee" });
  });
  it("keeps the code when the check did not get through, so it can be tried again", () => {
    const flow = play([...sent(), ...typed("123456"), { type: "failed", challengeId: "c1", problem: { kind: "offline" } }]);
    expect(flow).toMatchObject({ step: "code", status: "idle", code: "123456", problem: { kind: "offline" } });
    expect(play([{ type: "check" }], flow).status).toBe("checking");
  });
  it("keeps the name form open when the account could not be made", () => {
    const flow = play([...sent(), ...typed("123456"), { type: "nameNeeded", challengeId: "c1" }, { type: "create" }, { type: "failed", challengeId: "c1", problem: { kind: "generic" } }]);
    expect(flow).toMatchObject({ step: "details", creating: false, problem: { kind: "generic" } });
  });
  it("drops an answer for a code that is no longer the current one", () => {
    const back = play([...sent(), ...typed("123456"), { type: "back" }]);
    expect(back).toMatchObject({ step: "email", email: "a@example.com", challengeId: null, code: "" });
    expect(play([{ type: "signedIn", challengeId: "c1" }], back)).toBe(back);
    expect(play([{ type: "nameNeeded", challengeId: "c1" }], back)).toBe(back);
    const again = play(sent("c2"), back);
    expect(play([{ type: "wrong", challengeId: "c1" }], again)).toBe(again);
  });
  it("ignores a code that arrives after they went back", () => {
    const flow = play([{ type: "send" }, { type: "back" }, { type: "sent", email: "a@example.com", challengeId: "c1", at: 1 }]);
    expect(flow.step).toBe("email");
  });
  it("says so when the yes to offers could not be saved", () => {
    expect(play([{ type: "offersUnsaved" }]).offersUnsaved).toBe(true);
  });
});
