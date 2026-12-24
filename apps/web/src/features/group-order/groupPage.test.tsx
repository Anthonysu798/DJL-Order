import type { JoinedGroup } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EveryoneList } from "./EveryoneList.tsx";
import { keyFromHash } from "./groupKey.ts";
import { canChoose, readAgainMs } from "./groupModel.ts";
import { GroupStageNote } from "./GroupStageNote.tsx";
import { JoinForm } from "./JoinForm.tsx";

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const store = { slug: "boba-lab-king", name: "Boba Lab", timezone: "America/Toronto" };
const group = (over: Partial<JoinedGroup> = {}): JoinedGroup => ({
  organizer_name: "Alex", store, stage: "OPEN", fulfillment: "PICKUP", closes_at: "2027-01-15T18:30:00.000Z", limit_cents: null, ready_at: null,
  you: { name: "Mei", done: false, subtotal_cents: 625 }, lines: [],
  everyone: [{ name: "Alex", organizer: true, you: false, done: false, items: [] }, { name: "Mei", organizer: false, you: true, done: true, items: [{ name: "Milk Tea", quantity: 2 }, { name: "Taro", quantity: 1 }] }], ...over,
});

describe("the friends' page", () => {
  it("reads the key from the fragment only, and only a real one", () => {
    const key = "a".repeat(43);
    expect(keyFromHash(`#k=${key}`)).toBe(key);
    for (const bad of ["", "#", `#k=${key}x`, "#k=<script>", `#t=${key}`]) expect(keyFromHash(bad), bad).toBeNull();
  });
  it("reads again often while choosing, rarely once ordered, and stops when nothing can change", () => {
    expect((["OPEN", "CLOSED", "PAYING", "ORDERED", "NOT_ORDERED", null] as const).map(readAgainMs)).toEqual([5_000, 5_000, 5_000, 30_000, null, null]);
    expect([canChoose({ stage: "OPEN" }), canChoose({ stage: "PAYING" })]).toEqual([true, false]);
  });
  it("asks for a name only, and ties a refused one to its field", () => {
    const invitation = { organizer_name: "Alex", store, closes_at: "2027-01-15T18:30:00.000Z", limit_cents: 2000 };
    const out = html(<JoinForm invitation={invitation} busy={false} problem="group.errors.taken" onJoin={() => undefined} />);
    expect(text(out)).toMatch(/Alex invites you to order.*Boba Lab.*Alex pays.*1:30 p\.m\..*\$20\.00.*Your first name.*already uses that name/);
    expect(out).toContain('aria-invalid="true"');
    expect(out.match(/<input/g)).toHaveLength(1);
  });
  it("shows everybody's dishes and who is done", () => {
    expect(text(html(<EveryoneList group={group()} />))).toMatch(/Alex · Organizer Nothing yet Mei · You Done 2 × Milk Tea, 1 × Taro/);
  });
  it.each([["OPEN", ""], ["CLOSED", "Choosing is over"], ["PAYING", "Alex is paying"], ["ORDERED", "Waiting for the restaurant to accept."], ["NOT_ORDERED", "Ask Alex what happened."]] as const)("%s says so", (stage, words) => {
    expect(text(html(<GroupStageNote group={group({ stage })} />))).toContain(words);
  });
  it("shows the ready time on the restaurant's clock", () => {
    expect(text(html(<GroupStageNote group={group({ stage: "ORDERED", ready_at: "2027-01-15T17:45:00.000Z" })} />))).toBe("Ordered Ready around 12:45 p.m.");
  });
  it.each(LOCALES)("has words for everything in %s", (locale) => {
    const stages = (["CLOSED", "PAYING", "ORDERED", "NOT_ORDERED"] as const).map((stage) => <GroupStageNote key={stage} group={group({ stage })} />);
    expect(text(html(<>{stages}<EveryoneList group={group()} /><JoinForm invitation={{ organizer_name: "Alex", store, closes_at: "2027-01-15T18:30:00.000Z", limit_cents: 2000 }} busy={false} problem={null} onJoin={() => undefined} /></>, locale))).not.toMatch(/group\.|\{|undefined/);
  });
});
