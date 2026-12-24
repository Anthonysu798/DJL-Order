import { createHash } from "node:crypto";
import { ApiFailure } from "../api/index.ts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { limitOf } from "./GroupForm.tsx";
import { readGroupLink } from "./groupLink.ts";
import { GroupPanel, StillChoosing } from "./GroupPanel.tsx";
import { groupProblem } from "./groupProblem.ts";
import { qrCode } from "./qrCode.ts";
import type { HostedGroupFlow } from "./useHostedGroup.ts";

const ID = "0193c2a0-0000-7000-8000-000000000001";
const LINK = `https://www.djlorder.ca/g/${ID}#k=${"aB3_-".repeat(9).slice(0, 43)}`;
const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const group = (over: Partial<NonNullable<HostedGroupFlow["group"]>> = {}): NonNullable<HostedGroupFlow["group"]> => ({
  cart_id: ID, cart_revision: 3, organizer_name: "Alex", limit_cents: 2000, closes_at: "2027-01-15T18:30:00.000Z", timezone: "America/Toronto", state: "OPEN",
  people: [{ member_id: "a", name: "Mei", done: true, item_count: 2, sold_out: false }, { member_id: "b", name: "Sam", done: false, item_count: 1, sold_out: true }], ...over,
});
const flow = (over: Partial<HostedGroupFlow> = {}): HostedGroupFlow => ({
  offered: true, group: null, link: null, busy: false, problem: null, clear: () => undefined,
  start: async () => true, update: async () => true, newLink: async () => true, remove: async () => true, ...over,
});

describe("QR code of the link", () => {
  // These pictures were read back by the macOS QR reader (CIDetector) when they were made: sizes 1, 7 and 10.
  it.each([["hi", 21, "81240590f3a630b0"], [LINK, 45, "f0d99a4194cd3e24"], ["v".repeat(213), 57, "fab98ac44d7635fe"]])("draws %s the way readers expect", (link, size, print) => {
    const rows = qrCode(link) ?? [];
    expect(rows).toHaveLength(size);
    expect(createHash("sha256").update(rows.map((r) => r.map(Number).join("")).join("\n")).digest("hex").slice(0, 16)).toBe(print);
  });
  it("draws nothing for a text that doesn't fit", () => { expect(qrCode("v".repeat(214))).toBeNull(); });
});

describe("the organizer's part of the cart page", () => {
  it("limits: empty is none, a wrong amount is not a limit", () => {
    expect(["", " ", "20", "12,50", "0.50", "501", "abc"].map(limitOf)).toEqual([null, null, 2000, 1250, undefined, undefined, undefined]);
  });
  it("a remembered link counts only for this cart on this site", () => {
    const origin = "https://www.djlorder.ca";
    expect(readGroupLink(ID, origin, LINK)).toBe(LINK);
    for (const bad of [null, "", "x", LINK.replace("www.djlorder.ca", "evil.example"), LINK.replace("#k=", "?k="), LINK.replace("0001#", "0002#"), "javascript:alert(1)"]) expect(readGroupLink(ID, origin, bad), String(bad)).toBeNull();
  });
  it("offers it only where it is switched on", () => {
    expect(html(<GroupPanel flow={flow({ offered: false })} store="Boba Lab" />)).toBe("");
    expect(text(html(<GroupPanel flow={flow()} store="Boba Lab" />))).toContain("you pay for the whole order");
  });
  it("EC-248: shows who is done, who isn't, and whose dish sold out", () => {
    const out = html(<GroupPanel flow={flow({ group: group(), link: LINK })} store="Boba Lab" />);
    expect(text(out)).toMatch(/until 1:30 p\.m\..*\$20\.00.*Mei.*Done.*2 dishes.*Sam.*Still choosing.*1 dish.*sold out/);
    expect(out).toContain('aria-label="Remove Sam"');
    expect(out).toContain('aria-label="QR code with the link"');
  });
  it("without the link it says how to get a new one; closed, it offers more time instead", () => {
    expect(text(html(<GroupPanel flow={flow({ group: group() })} store="Boba Lab" />))).toContain("make a new one");
    const closed = text(html(<GroupPanel flow={flow({ group: group({ state: "CLOSED" }), link: LINK })} store="Boba Lab" />));
    expect(closed).toContain("Give 30 more minutes");
    expect(closed).not.toContain("Copy link");
  });
  it("warns before checkout only while somebody is still choosing", () => {
    expect(text(html(<StillChoosing group={group()} />))).toContain("1 friend is still choosing.");
    expect(html(<StillChoosing group={group({ state: "CLOSED" })} />)).toBe("");
    expect(html(<StillChoosing group={null} />)).toBe("");
  });
  it.each(LOCALES)("has words for everything in %s", (locale) => {
    expect(text(html(<><GroupPanel flow={flow({ group: group(), link: LINK })} store="Boba Lab" /><StillChoosing group={group()} /></>, locale))).not.toMatch(/group\.|\{|undefined/);
  });
  it("says what is wrong", () => {
    const problem = (code: string, details = {}) => groupProblem(new ApiFailure(400, code, "", details));
    expect([problem("UNSAFE_TEXT"), problem("VALIDATION_FAILED", { reason: "NAME_TAKEN" }), problem("CART_LIMIT", { limit: "people" }), problem("CART_LIMIT", { limit: "person" }), problem("CART_LOCKED"), problem("INTERNAL"), groupProblem(new Error("x"))])
      .toEqual(["group.errors.name", "group.errors.taken", "group.errors.full", "group.errors.limit", "group.errors.closed", "group.errors.generic", "group.errors.generic"]);
  });
});
