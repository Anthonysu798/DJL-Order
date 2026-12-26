import type { MyCredits, MyInvite } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { CreditsPage } from "./CreditsPage.tsx";
import { InvitePage } from "./InvitePage.tsx";
import { joinProblem, phoneProblem } from "./inviteProblem.ts";
import { JoinPage } from "./JoinPage.tsx";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }) }));

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const offer: MyCredits["offer"] = {
  invitations: "OPEN", each_cents: 500, min_food_cents: 2500, hold_days: 7, friends_per_month: 5, reward_cents: 300, reward_orders: 10, reward_min_food_cents: 2500, use_min_food_cents: 1500, use_max_cents: 500,
};
const credits: MyCredits = {
  available_cents: 800, held_cents: 500, to_cover_cents: 200, lines: [{ kind: "INVITED", cents: 500, at: "2027-01-10T17:00:00.000Z" }, { kind: "USED", cents: -500, at: "2027-01-12T17:00:00.000Z" }],
  stamps: { counted: 4, waiting: 1, needed: 10, reward_cents: 300, min_food_cents: 2500 }, waiting_rewards_cents: 0, earning_stopped: false, offer,
};
const invite: MyInvite = {
  link: "https://www.djlorder.ca/invite/ABCDEFGH", friends: [{ step: "ORDERED", joined_on: "2027-01-10", pays_after: "2027-01-19" }], used: null, earning_stopped: false, offer,
};

describe("credits and invitations (M11 §4.4)", () => {
  it("shows what somebody has, what is set aside, and where it came from", () => {
    const page = text(html(<CreditsPage c={credits} />));
    for (const words of ["$8.00", "$5.00 is set aside", "You used $2.00 from an order that was refunded later.", "4 of 10 stamps", "1 more counts 7 days after its order.", "A friend you invited ordered", "Used on an order"]) expect(page).toContain(words);
  });

  it("the text to share says that the sender gets a credit too", () => {
    expect(text(html(<InvitePage first={invite} />))).toContain("you get a $5.00 credit, and so do I.");
  });

  it("no link while invitations are paused, earning is stopped, or before a finished order", () => {
    for (const first of [{ ...invite, offer: { ...offer, invitations: "PAUSED" as const } }, { ...invite, earning_stopped: true, link: null }, { ...invite, link: null }]) {
      expect(html(<InvitePage first={first} />)).not.toContain("/invite/ABCDEFGH");
    }
  });

  it("an invited friend is asked for their number before anything else, and not again once it is confirmed", () => {
    const asked = (phone_confirmed: boolean) => text(html(<InvitePage first={{ ...invite, link: null, used: { step: "JOINED", phone_confirmed, pays_after: null } }} />));
    expect(asked(false)).toContain("Confirm your mobile number first");
    expect(asked(true)).toContain("Your number is confirmed.");
  });

  it("before sign-in: the offer, its rules and the way to sign in; nothing about whose link it is", () => {
    const page = (signedIn: boolean) => text(html(<JoinPage code="ABCDEFGH" offer={offer} signedIn={signedIn} />));
    expect(page(false)).toContain("Sign in or create an account");
    expect(page(false)).not.toContain("ABCDEFGH");
    expect(page(true)).toContain("Use this invitation");
  });

  it("every state has words in every language", () => {
    for (const locale of LOCALES) {
      for (const step of ["JOINED", "ORDERED", "CHECKING", "NEXT_MONTH", "PAID", "NOT_COUNTED"] as const) {
        const page = html(<InvitePage first={{ ...invite, used: { step, phone_confirmed: true, pays_after: null } }} />, locale);
        expect(page).not.toMatch(/growth\.|\{\w+\}/u);
      }
      expect(html(<CreditsPage c={{ ...credits, earning_stopped: true, waiting_rewards_cents: 300 }} />, locale)).not.toMatch(/growth\.|\{\w+\}/u);
    }
  });

  it("says what is wrong, and never blames the person for our own trouble", () => {
    const failure = (code: string, details = {}) => new ApiFailure(409, code, "x", details);
    expect(joinProblem(failure("INVALID_TRANSITION", { reason: "CANNOT_USE" }))).toBe("growth.join.cannotUse");
    expect(phoneProblem(failure("VALIDATION_FAILED", { reason: "INTERNET_NUMBER" }))).toBe("growth.phone.problem.internet");
    expect(joinProblem(new Error("offline"))).toBe("growth.failed");
  });
});
