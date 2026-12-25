// What each part of the help conversation renders, as static markup (apps/web has no jsdom). Sending, polling and the
// photo rules are covered by the tests beside them and by the browser tests (packages/testing/e2e).
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { createRef, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CaseTurns } from "./CaseTurns.tsx";
import { Composer } from "./Composer.tsx";
import { HelpHead } from "./HelpHead.tsx";
import { HelpSide, OrderStrip } from "./HelpSide.tsx";
import { HelpSkeleton } from "./HelpSkeleton.tsx";
import { OrderHelpPage } from "./OrderHelpPage.tsx";
import { ReportStep } from "./ReportStep.tsx";
import type { SentReport } from "./useReport.ts";
import type { SupportCase } from "./useSupportThread.ts";

const ORDER_ID = "0192f0aa-1111-7000-8000-000000000001";
const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const noop = () => undefined;
const order = { store_name: "Chatime Yonge", short_code: "K7P-2QX", stage: "PREPARING", fulfillment: "PICKUP" } as const;
const said = [
  { id: "m1", from_us: true, body: "Sorry about that. Which tea was missing?", sent_at: "2026-12-21T19:00:00.000Z" },
  { id: "m2", from_us: false, body: "The classic milk tea.", sent_at: "2026-12-21T19:05:00.000Z" },
];
const one = (over: Partial<SupportCase> = {}): SupportCase => ({ id: "c1", category: "MISSING_ITEM", status: "ANSWERED", opened_at: "2026-12-21T18:50:00.000Z", description: "One tea is missing <b>from the bag</b>.", may_reply: true, messages: said, ...over });
const sent: SentReport = {
  result: { case_id: "c1", reference: "ABCD1234", priority: "URGENT" }, left: { caseId: "c1", waiting: [], unreadable: 2 },
  category: "ALLERGY_REACTION", description: "Hives after the milk tea", photos: [], at: "2026-12-21T18:50:00.000Z",
};
const turns = (c: SupportCase, s: SentReport | null = null, onAnswer?: () => void) => html(<CaseTurns c={c} sent={s} store="Chatime Yonge" retryPhotos={(left) => Promise.resolve(left)} onAnswer={onAnswer} />);

describe("a report and its answers, as a conversation", () => {
  it("labels the staff's words as support staff, the customer's as theirs, each with its time", () => {
    const out = turns(one());
    const words = text(out);
    expect(words).toContain("Something is missing · Sent");
    expect(words).toContain("We answered");
    expect(out).toMatch(/Sorry about that\. Which tea was missing\?<\/p><p class="hc-meta">Support staff · <time dateTime="2026-12-21T19:00:00\.000Z">/);
    expect(out).toMatch(/class="hc-m me".*The classic milk tea\.<\/p><p class="hc-meta">You · <time/);
    expect(out).toContain("One tea is missing &lt;b&gt;from the bag&lt;/b&gt;."); // text, never markup
    expect(words).not.toMatch(/assistant|\bAI\b|bot/i);
  });
  it("says nobody answered yet, and offers a second open report to answer", () => {
    const words = text(turns(one({ status: "OPEN", messages: [] }), null, noop));
    expect(words).toContain("We're looking into it");
    expect(words).toContain("No answer yet. We'll email you when there is one.");
    expect(words).toContain("Answer this one");
  });
  it("a report sent just now: the heading, its reference, the urgent line and the files that could not go", () => {
    const out = turns(one({ category: "ALLERGY", status: "OPEN", description: "Hives after the milk tea", messages: [] }), sent);
    const words = text(out);
    expect(out).toMatch(/<h2>We(&#x27;|')ve got it<\/h2><code>Reference ABCD1234<\/code>/);
    expect(out).toMatch(/role="status"[^>]*class="hc-fold"|class="hc-fold"[^>]*role="status"/);
    expect(words).toContain("Our team sees this first. If anyone feels worse, call 911.");
    expect(words).toContain("A person on our team will look into it with Chatime Yonge.");
    expect(words).toContain("2 files weren't a photo we can read, so we left it out.");
    expect(words).not.toContain("No answer yet");
  });
});

describe("writing a report", () => {
  const step = (category: "MISSING_ITEM" | "ALLERGY_REACTION", words = "", photoCount = 0, locale: Locale = "en-CA") =>
    html(<ReportStep store="Chatime Yonge" code="K7P-2QX" category={category} busy={false} text={words} photoCount={photoCount} onCategory={noop} />, locale);

  it("offers the seven kinds as radio buttons, one chosen, and shows what will be sent", () => {
    const out = step("MISSING_ITEM");
    expect(out.match(/<input type="radio"/g)).toHaveLength(7);
    expect(out).toMatch(/<input type="radio" name="hc-category" checked="" value="MISSING_ITEM"|value="MISSING_ITEM"[^>]*checked=""/);
    expect(out).toMatch(/role="radiogroup" aria-labelledby="hc-question"/);
    const words = text(out);
    expect(words).toContain("What went wrong?");
    expect(words).toContain("Going to the support team Not sent yet");
    expect(words).toContain("Order K7P-2QX, Chatime Yonge");
    expect(words).toContain("Your message Not written yet");
    expect(words).toContain("Photos None");
    expect(words).not.toContain("911");
  });
  it("puts 911 first for an allergic reaction, in a region read out at once", () => {
    const out = step("ALLERGY_REACTION", "Hives", 2);
    expect(out).toMatch(/aria-live="assertive"[^>]*>.*call 911 now\. Then tell us here\./);
    const words = text(out);
    expect(words).toContain("Topic Someone is having an allergic reaction");
    expect(words).toContain("Your message Hives");
    expect(words).toContain("Photos 2 photos");
  });
  it("never cuts a long message inside a character", () => {
    expect(text(step("MISSING_ITEM", "茶".repeat(200), 0, "zh-Hans"))).toContain(`${"茶".repeat(89)}…`);
  });
});

describe("the message box", () => {
  const box = (over: Partial<Parameters<typeof Composer>[0]> = {}) => html(
    <Composer id="hc-report" label="Tell us what happened" placeholder="Describe what happened" sendLabel="Send" value="" busy={false} box={createRef()} fault={null} problem={null}
      photos={{ list: [], problem: null, choose: noop, remove: noop }} onChange={noop} onSend={noop} {...over} />,
  );
  it("has one labelled field, a count, one way to add photos and one send button", () => {
    const out = box();
    expect(out).toMatch(/<label for="hc-report" class="cx-sr">Tell us what happened<\/label><textarea[^>]*id="hc-report"[^>]*maxLength="1000"/);
    expect(out.match(/<input type="file"/g)).toHaveLength(1);
    expect(out).toMatch(/accept="image\/jpeg,image\/png,image\/webp"[^>]*aria-label="Add photos"|aria-label="Add photos"[^>]*accept="image\/jpeg,image\/png,image\/webp"/);
    expect(out.match(/<button/g)).toHaveLength(1);
    expect(out).toMatch(/<button type="submit" class="hc-send idle" aria-label="Send">/);
    expect(text(out)).toContain("0 / 1,000");
    expect(text(out)).toContain("Leave out card numbers and passwords.");
  });
  it("says what is missing, what is wrong with a photo and why a send did not work", () => {
    const out = box({ fault: "Tell us what happened, in a few words.", problem: "offline", photos: { list: [], problem: "size", choose: noop, remove: noop } });
    expect(out.match(/role="alert"/g)).toHaveLength(3);
    expect(out).toMatch(/aria-invalid="true"[^>]*aria-describedby="hc-report-error hc-report-count hc-report-safe"/);
    const words = text(out);
    expect(words).toContain("A photo can be 10 MB at most.");
    expect(words).toContain("You're offline. Your words are still here.");
  });
  it("an answer carries no photos and says when it went", () => {
    const out = box({ id: "hc-reply", label: "Your answer", photos: undefined, status: "Sent. We'll email you when we answer.", value: "Thanks" });
    expect(out).not.toContain('type="file"');
    expect(out).toMatch(/<p role="status" class="hc-said">Sent\./);
    expect(out).toContain('class="hc-send"');
  });
});

describe("around the conversation", () => {
  it("names the page and who answers, and never an assistant", () => {
    const out = html(<HelpHead orderId={ORDER_ID} onAnother={noop} />);
    expect(out).toMatch(/<h1 id="hc-title">Get help with your order<\/h1>/);
    expect(out).toContain(`href="/o/${ORDER_ID}"`);
    expect(text(out)).toContain("A person on the support team reads every report.");
    expect(out).toMatch(/aria-label="Report something else"/);
    expect(text(out)).not.toMatch(/assistant|automated/i);
  });
  it("shows the order, its progress and what was reported about it", () => {
    const out = html(<HelpSide order={order} orderId={ORDER_ID} cases={[one()]} sentId="c1" reference="ABCD1234" />);
    const words = text(out);
    expect(words).toContain("Chatime Yonge Order K7P-2QX · Pickup");
    expect(out).toMatch(/role="img" aria-label="Step 2 of 4"><i class="d"><\/i><i class="n"><\/i><i><\/i><i><\/i>/);
    expect(words).toContain("Being prepared");
    expect(words).toMatch(/Something is missing ABCD1234 · .*Answered/);
    expect(words).toContain("In an emergency, call 911 first.");
    expect(text(html(<HelpSide order={{ ...order, stage: "CANCELED" }} orderId={ORDER_ID} cases={[]} sentId={null} reference={null} />))).toContain("Canceled");
    expect(html(<HelpSide order={{ ...order, stage: "CANCELED" }} orderId={ORDER_ID} cases={[]} sentId={null} reference={null} />)).not.toContain('role="img"');
    expect(text(html(<OrderStrip order={order} orderId={ORDER_ID} />))).toBe("About order K7P-2QX Being prepared Open order");
  });
  it("loading: the layout's shapes and one line for a screen reader", () => {
    for (const out of [html(<HelpSkeleton />), html(<OrderHelpPage orderId={ORDER_ID} />)]) {
      expect(out).toMatch(/<main id="main" class="main hc" data-fill="true" aria-busy="true"><p role="status" class="cx-sr">Loading your order…<\/p>/);
      expect(out).toContain("hc-sk-cmp");
    }
  });
  it("reads in every language without a missing word", () => {
    for (const locale of ["en-CA", "fr-CA", "zh-Hans", "zh-Hant"] as const) {
      const out = [html(<HelpSide order={order} orderId={ORDER_ID} cases={[one()]} sentId={null} reference={null} />, locale), turns(one()), html(<HelpHead orderId={ORDER_ID} />, locale),
        html(<ReportStep store="S" code={undefined} category="OTHER" busy={false} text="" photoCount={1} onCategory={noop} onCancel={noop} />, locale)].join("");
      expect(out).not.toMatch(/helpChat\.|track\.|common\./);
    }
  });
});
