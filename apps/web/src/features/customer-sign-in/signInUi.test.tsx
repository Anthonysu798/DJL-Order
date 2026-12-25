// What the three steps draw, and what the calls behind them send. Nothing here may offer a way to sign in that does not
// exist (phone, Apple, Google), tick the offers box for anybody, or say whether an address has an account.
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeStep } from "./CodeStep.tsx";
import { CustomerSignIn } from "./CustomerSignIn.tsx";
import { DetailsStep } from "./DetailsStep.tsx";
import { signInApi } from "./signInApi.ts";
import { START, type Flow } from "./signInFlow.ts";
import type { SignIn } from "./useSignIn.ts";

vi.mock("next/navigation", () => ({
  usePathname: () => "/account/sign-in", useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const words = (out: string) => out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const nothing = () => undefined;
const at = (flow: Partial<Flow>): SignIn => ({ flow: { ...START, ...flow }, send: nothing, enter: nothing, retry: nothing, back: nothing, name: nothing, create: nothing, next: "/account" });
const CODE: Partial<Flow> = { step: "code", email: "jordan@example.com", challengeId: "c1", sentAt: 1000 };

describe("step 1: the email", () => {
  const out = html(<CustomerSignIn next="/cart" base="" showDevMailbox={false} />);
  it("is one page with one main, one heading and one field", () => {
    expect(out.match(/<main/g)).toHaveLength(1);
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain("Sign in or create an account");
    expect(out.match(/<input/g)).toHaveLength(1);
    expect(out).toContain('autoComplete="email"');
    expect(words(out)).toContain("No password to remember.");
  });
  it("offers only the emailed code", () => {
    for (const absent of ["Apple", "Google", "Phone", "Mobile number", "+1", "Text me"]) expect(words(out), absent).not.toContain(absent);
    expect(out).toMatch(/<button type="submit"[^>]*disabled=""[^>]*aria-disabled="true"[^>]*>Email me a code/);
  });
  it("opens the legal pages beside the form and keeps the way out", () => {
    for (const page of ["terms", "privacy"]) expect(out).toContain(`href="/legal/${page}" target="_blank" rel="noopener noreferrer"`);
    expect(out).toContain("Browse without an account");
    expect(words(out)).toContain("Canada · Prices in CAD");
  });
  it("keeps the language of the address in its links", () => {
    expect(html(<CustomerSignIn next="/cart" base="/fr" showDevMailbox={false} />, "fr-CA")).toContain('href="/fr/legal/terms"');
  });
  it("has every word in every language", () => {
    for (const locale of LOCALES) expect(html(<CustomerSignIn next="/" base="" showDevMailbox={false} />, locale), locale).not.toMatch(/>(signin|verify|signup|frame|common)\.[a-z]/i);
  });
});

describe("step 2: the code", () => {
  it("draws six boxes over one input that the keyboard can fill from the email", () => {
    const out = html(<CodeStep signIn={at(CODE)} showDevMailbox={false} />);
    expect(out.match(/class="wb-box/g)).toHaveLength(6);
    expect(out).toContain('autoComplete="one-time-code"');
    expect(out).toContain('inputMode="numeric"');
    expect(out).toContain('aria-label="6-digit code"');
    expect(words(out)).toContain("We sent a 6-digit code to jordan@example.com .");
    expect(words(out)).toContain("No code yet? Send a new code in 0:30");
    expect(out).toMatch(/<button type="button" class="wb-lk" disabled="" aria-disabled="true">Send a new code/);
    expect(out).not.toContain("Mailpit");
  });
  it("says a code is wrong, and how many tries are left once few remain", () => {
    const first = html(<CodeStep signIn={at({ ...CODE, status: "bad", wrong: 1, code: "000000" })} showDevMailbox={false} />);
    expect(first).toContain('class="wb-otp wb-code rise bad fx"');
    expect(first).toContain('aria-invalid="true"');
    expect(words(first)).toContain("That code is not right.");
    expect(words(first)).not.toContain("left.");
    expect(words(html(<CodeStep signIn={at({ ...CODE, status: "bad", wrong: 4 })} showDevMailbox={false} />))).toContain("1 try left.");
    expect(words(html(<CodeStep signIn={at({ ...CODE, status: "bad", wrong: 3 })} showDevMailbox={false} />))).toContain("2 tries left.");
  });
  it("locks an expired code and offers a new one at once", () => {
    const out = html(<CodeStep signIn={at({ ...CODE, status: "expired" })} showDevMailbox={false} />);
    expect(out).toContain('class="wb-otp wb-code rise lock"');
    expect(out).toMatch(/<input[^>]*disabled=""/);
    expect(words(out)).toContain("This code no longer works");
    expect(out).toMatch(/<button type="button" class="btn w lg press wb-wide" aria-busy="false">.*Email me a new code/);
    expect(words(out)).not.toContain("No code yet?");
  });
  it("says what is happening to the code", () => {
    expect(words(html(<CodeStep signIn={at({ ...CODE, status: "checking", code: "123456" })} showDevMailbox={false} />))).toContain("Checking the code");
    expect(words(html(<CodeStep signIn={at({ ...CODE, status: "ok", code: "123456", done: true })} showDevMailbox={false} />))).toContain("Code confirmed");
    expect(words(html(<CodeStep signIn={at({ ...CODE, resent: true })} showDevMailbox={false} />))).toContain("New code sent");
    const lost = words(html(<CodeStep signIn={at({ ...CODE, code: "123456", problem: { kind: "offline" } })} showDevMailbox={false} />));
    expect(lost).toContain("No connection.");
    expect(lost).toContain("Try again");
    expect(words(html(<CodeStep signIn={at({ ...CODE, problem: { kind: "rateLimited", minutes: 15 } })} showDevMailbox={false} />))).toContain("Wait 15 minutes, then try again.");
  });
  it("says where codes arrive on a developer's machine only", () => {
    expect(html(<CodeStep signIn={at(CODE)} showDevMailbox />)).toContain("Mailpit");
  });
});

describe("step 3: the name of somebody new", () => {
  const DETAILS: Partial<Flow> = { ...CODE, step: "details", status: "ok", code: "123456" };
  it("never ticks offers for anybody (CASL)", () => {
    const out = html(<DetailsStep signIn={at(DETAILS)} base="" />);
    expect(out).toMatch(/<button type="button" class="ck" role="checkbox" aria-checked="false">/);
    expect(words(out)).toContain("Optional. You can unsubscribe at any time.");
  });
  it("waits for both names and shows the label the restaurant reads", () => {
    const empty = html(<DetailsStep signIn={at(DETAILS)} base="" />);
    expect(empty).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>Create account/);
    expect(words(empty)).toContain("The restaurant will see Your name");
    const named = html(<DetailsStep signIn={at({ ...DETAILS, first: "Jordan", last: "Lee" })} base="" />);
    expect(words(named)).toContain("The restaurant will see Jordan L.");
    expect(named).toContain(">JL<");
    expect(named).not.toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(named).toContain('maxLength="60"');
  });
  it("shows the address the code proved, and nothing to fill in beside the two names", () => {
    const out = html(<DetailsStep signIn={at(DETAILS)} base="" />);
    expect(words(out)).toContain("jordan@example.com Email");
    expect(words(out)).toContain("Verified");
    expect(out.match(/<input/g)).toHaveLength(2);
  });
  it("still lets them go on when the yes to offers could not be saved", () => {
    const out = html(<DetailsStep signIn={at({ ...DETAILS, first: "Jordan", last: "Lee", offers: true, done: true, creating: true, offersUnsaved: true })} base="" />);
    expect(out).toMatch(/<a class="btn k d lg press wb-wide wb-go" href="\/account">Continue<\/a>/);
    expect(words(out)).toContain("We could not save your choice about offers");
  });
});

describe("the calls", () => {
  const calls: { url: string; body: unknown }[] = [];
  const answer = (status: number, body?: unknown) => {
    vi.stubGlobal("document", { cookie: "" });
    vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => {
      calls.push({ url, body: init.body ? JSON.parse(init.body) : undefined });
      return new Response(body === undefined ? null : JSON.stringify(body), { status });
    });
  };
  afterEach(() => { vi.unstubAllGlobals(); calls.length = 0; });

  it("asks for a code the same way for every address", async () => {
    answer(200, { challenge_id: "c1", expires_at: "2026-01-01T00:00:00Z" });
    expect(await signInApi.start("jordan@example.com", "fr-CA")).toEqual({ ok: true, challengeId: "c1" });
    expect(calls).toEqual([{ url: "/v1/auth/otp/start", body: { email: "jordan@example.com", purpose: "SIGN_UP", locale: "fr-CA" } }]);
  });
  it("checks the code as a customer, with the name only when there is one", async () => {
    answer(204);
    expect(await signInApi.verify({ challengeId: "c1", code: "123456", email: "jordan@example.com", locale: "en-CA" })).toEqual({ kind: "signedIn" });
    expect(await signInApi.verify({ challengeId: "c1", code: "123456", email: "jordan@example.com", locale: "en-CA", names: { first: " Jordan ", last: "Lee" } })).toEqual({ kind: "signedIn" });
    expect(calls.map((c) => c.body)).toEqual([
      { challenge_id: "c1", code: "123456", surface: "CUSTOMER" },
      { challenge_id: "c1", code: "123456", surface: "CUSTOMER", sign_up: { email: "jordan@example.com", first_name: "Jordan", last_name: "Lee", locale: "en-CA" } },
    ]);
  });
  it("reads the API's own answers", async () => {
    answer(400, { error: { code: "VALIDATION_FAILED", message: "x", details: { fields: [{ path: "sign_up", code: "required" }] } } });
    expect(await signInApi.verify({ challengeId: "c1", code: "123456", email: "a@example.com", locale: "en-CA" })).toEqual({ kind: "nameNeeded" });
    answer(429, { error: { code: "RATE_LIMITED", message: "x", details: { retry_after_s: 900 } } });
    expect(await signInApi.start("a@example.com", "en-CA")).toEqual({ ok: false, problem: { kind: "rateLimited", minutes: 15 } });
  });
  it("saves a yes to offers, and reports when it could not", async () => {
    answer(204);
    expect(await signInApi.allowOffers("zh-Hant")).toBe(true);
    expect(calls).toEqual([{ url: "/v1/me/marketing", body: { email: true, locale: "zh-Hant" } }]);
    answer(500, { error: { code: "INTERNAL", message: "x" } });
    expect(await signInApi.allowOffers("en-CA")).toBe(false);
  });
});
