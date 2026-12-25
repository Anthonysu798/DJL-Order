// /help as it is first drawn: the board's layout with what is real, and nothing that pretends to be a chat.
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HelpPanel } from "./HelpAnswers.tsx";
import { HelpOrderPicker, HelpSideOrders } from "./HelpOrders.tsx";
import type { HelpOrder, HelpOrdersState } from "./helpOrders.ts";
import { HelpPage } from "./HelpPage.tsx";
import { HelpSkeleton } from "./HelpSkeleton.tsx";
import { topicOf } from "./helpTopics.ts";

const html = (node: ReactNode, locale: Locale = "en-CA") =>
  renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>).replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const words = messagesFor("en-CA");
const EMAIL = "help@djl.test";
const order = (n: number, stage: HelpOrder["stage"]): HelpOrder => ({
  order_id: `0190a1b2-0000-7000-8000-00000000000${n}`, store_name: `Kitchen ${n} <b>`, store_slug: `kitchen-${n}`, placed_at: "2026-12-20T23:10:00.000Z",
  total_cents: 1000 + n, stage, items_summary: `${n} × Soup`,
});
const ready = (orders: HelpOrder[], more = false): HelpOrdersState => ({ kind: "ready", orders, more });
const noop = () => undefined;

describe("the help centre", () => {
  const out = html(<HelpPage email={EMAIL} />);
  it("is one main that fills the window, titled Help, with the nine topics as buttons", () => {
    expect(out).toContain('<main id="main" class="main hp" data-fill="">');
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain(`<h1 id="hp-title">${words["shop.help.title"]}</h1>`);
    expect(out.match(/class="hp-tp[^"]*" aria-pressed="false"/g)).toHaveLength(9);
    expect(out).toContain(words["help.topic.allergy.label"]);
  });
  it("shows the questions the page always had, each once, closed, with its answer in the page", () => {
    for (const q of ["fees", "charged", "cancel", "wrong", "allergy", "chat", "ranking"]) {
      expect(out.split(`<details id="${q}" class="hp-q">`)).toHaveLength(2);
      expect(out.split(words[`shop.help.${q}.q`] ?? "?")).toHaveLength(2);
      expect(out).toContain(words[`shop.help.${q}.a`]);
    }
  });
  it("gives the support email as a link, the 911 note, and the legal pages in the reader's language", () => {
    expect(out).toContain(`<a href="mailto:${EMAIL}">${EMAIL}</a>`);
    expect(out).toContain(words["help.tips.emergency"]);
    expect(html(<HelpPage email={EMAIL} base="/fr" />, "fr-CA")).toContain('href="/fr/legal/refunds"');
  });
  it("has a search field and no message box, upload or send button", () => {
    expect(out).toContain('<form class="hp-cmp" role="search">');
    expect(out).toContain('type="search"');
    expect(out).not.toMatch(/<textarea|type="file"|role="log"/);
  });
  it.each(LOCALES)("renders in %s without a missing word", (locale) => {
    expect(html(<HelpPage email={EMAIL} />, locale)).not.toMatch(/>(help|shop|frame|track|common)\.[a-z]+[\w.]*</i);
  });
  it("has a skeleton with the same frame", () => {
    const sk = html(<HelpSkeleton />);
    expect(sk).toContain('<main id="main" class="main hp" data-fill="" aria-busy="true">');
    expect(sk.match(/hp-sk-tile/g)).toHaveLength(9);
  });
});

describe("a topic's answers", () => {
  const panel = (topic: Parameters<typeof topicOf>[0], state: HelpOrdersState, query = "") => html(
    <HelpPanel topic={query ? null : topic} query={query} ids={query ? [] : topicOf(topic).questions} base="" opened={null} email={EMAIL} orders={{ state, retry: noop }} onReset={noop} headingRef={null} />,
  );
  it("puts the 911 notice first on the allergy topic, then the orders", () => {
    const out = panel("allergy", ready([order(1, "DELIVERED")]));
    expect(out.indexOf(words["help.urgent.title"] ?? "?")).toBeGreaterThan(0);
    expect(out.indexOf(words["help.urgent.title"] ?? "?")).toBeLessThan(out.indexOf("/help/orders/"));
    expect(out).toContain(words["shop.help.allergy.a"]);
  });
  it("links a problem to the order's own help page and a status question to the order page", () => {
    expect(panel("food", ready([order(1, "DELIVERED")]))).toContain('href="/help/orders/0190a1b2-0000-7000-8000-000000000001"');
    const where = panel("where", ready([order(2, "PREPARING")]));
    expect(where).toContain('href="/o/0190a1b2-0000-7000-8000-000000000002"');
    expect(where).not.toContain("/help/orders/");
  });
  it("has no order list on topics that are not about an order", () => {
    expect(panel("account", ready([order(1, "DELIVERED")]))).not.toContain("hp-it");
    expect(panel("account", ready([]))).toContain('href="/account"');
  });
  it("says so when a search finds nothing, and offers the email", () => {
    const out = panel("other", ready([]), "zeppelin");
    expect(out).toContain(words["help.answers.none"]);
    expect(out).toContain("No answers");
    expect(out).toContain(`href="mailto:${EMAIL}"`);
  });
});

describe("choosing an order", () => {
  const pick = (state: HelpOrdersState) => html(<HelpOrderPicker state={state} retry={noop} to="report" />);
  it("asks a visitor to sign in, and tells someone without an account where their link is", () => {
    const out = pick({ kind: "guest" });
    expect(out).toContain('href="/account"');
    expect(out).toContain(words["help.orders.guest"]);
    expect(out).not.toContain("/help/orders/");
  });
  it("shows grey rows while loading and a retry when the orders could not be read", () => {
    expect(pick({ kind: "loading" })).toContain('aria-busy="true"');
    const failed = pick({ kind: "failed", offline: false });
    expect(failed).toContain(words["help.orders.failed"]);
    expect(failed).toContain(words["common.actions.retry"]);
    expect(pick({ kind: "failed", offline: true })).toContain(words["help.orders.offline"]);
  });
  it("lists five at most, with the server's amounts, names as text, and a way to the rest", () => {
    const out = pick(ready([1, 2, 3, 4, 5, 6].map((n) => order(n, n === 1 ? "PREPARING" : "DELIVERED"))));
    expect(out.match(/class="hp-ir"/g)).toHaveLength(5);
    expect(out).toContain("$10.01");
    expect(out).toContain("Kitchen 1 &lt;b&gt;");
    expect(out).toContain(words["frame.ticket.stage.PREPARING"]);
    expect(out).toContain('href="/account/orders"');
    expect(pick(ready([order(1, "DELIVERED")]))).not.toContain('href="/account/orders"');
    expect(pick(ready([]))).toContain(words["help.orders.empty"]);
  });
  it("in the side panel, shows the order on its way with its progress, then the newest three others", () => {
    const out = html(<HelpSideOrders state={ready([order(1, "DELIVERED"), order(2, "PREPARING"), order(3, "CANCELED"), order(4, "DELIVERED"), order(5, "DELIVERED")])} />);
    expect(out).toContain('<i class="d"></i><i class="d"></i><i class="n"></i><i class=""></i><i class=""></i>');
    expect(out).toContain('href="/o/0190a1b2-0000-7000-8000-000000000002"');
    expect(out.match(/class="hp-rq"/g)).toHaveLength(3);
    expect(out).toContain(words["help.stage.CANCELED"]);
    expect(html(<HelpSideOrders state={{ kind: "failed", offline: false }} />)).toBe("");
    expect(html(<HelpSideOrders state={{ kind: "guest" }} />)).toContain(words["help.side.signIn"]);
  });
});
