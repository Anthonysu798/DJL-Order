// /chat keeps what the home page said about ordering from a chat: the offer, the way into each assistant (or that it is
// not open yet), the example order to the cent, and what an order costs.
import { CATALOGS, getTranslator } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatOrderPage } from "./ChatOrderPage.tsx";
import { ASKS, assistantLink, fromHalf, SAMPLE } from "./chatOrderModel.ts";

const t = getTranslator("en-CA");
const show = (links: { chatgpt: string | null; claude: string | null }, base?: string) =>
  renderToStaticMarkup(<ChatOrderPage t={t} locale="en-CA" links={links} base={base} />).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("assistant links", () => {
  it("counts only a plain https address as set", () => {
    expect(assistantLink("https://chatgpt.com/g/djl")).toBe("https://chatgpt.com/g/djl");
    for (const v of [undefined, "", "http://x.example", "javascript:alert(1)", " https://x.example"]) expect(assistantLink(v)).toBeNull();
  });
});

describe("the examples", () => {
  it("are sentences every language has, each once", () => {
    const used = new Set<string>(ASKS.map((a) => a.key));
    expect(used.size).toBe(ASKS.length);
    for (const a of ASKS) expect(t(a.key), a.key).not.toBe(a.key);
    for (const k of Object.keys(CATALOGS["en-CA"].chatOrder.asks)) expect(used.has(`chatOrder.asks.${k}`), k).toBe(true);
  });
  it("start halfway in the second row", () => {
    expect(fromHalf([1, 2, 3, 4])).toEqual([3, 4, 1, 2]);
    expect(fromHalf([])).toEqual([]);
  });
});

describe("/chat", () => {
  it("the example order adds up", () => { expect(SAMPLE.food + SAMPLE.fee + SAMPLE.tax).toBe(SAMPLE.total); });

  it("says what the home page said: the offer, paying on our page, the bill, what it costs", () => {
    const out = show({ chatgpt: null, claude: null });
    for (const key of ["shop.home.assistantTitle", "shop.home.assistantLead", "shop.home.assistantPay", "shop.home.title", "shop.home.lead", "shop.home.moneyTitle",
      "shop.home.money.feeNote", "shop.home.money.tipNote", "shop.home.chargeTitle", "shop.home.chargeBody", "shop.home.slipItem", "shop.home.restaurantsAction"] as const) expect(out, key).toContain(t(key));
    for (const amount of ["$12.50", "$1.00", "$1.76", "$15.26"]) expect(out).toContain(amount);
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain('<main id="main" class="main wb-pg">');
  });

  it("links to an assistant only when its address is set", () => {
    const none = show({ chatgpt: null, claude: null });
    expect(none).toContain(t("shop.home.assistantSoon"));
    expect(none).not.toContain(t("shop.home.openChatgpt"));
    const one = show({ chatgpt: null, claude: "https://claude.example/djl" });
    expect(one).toContain('href="https://claude.example/djl"');
    expect(one).toContain(t("shop.home.openClaude"));
    expect(one).not.toContain(t("shop.home.openChatgpt"));
    expect(one).not.toContain(t("shop.home.assistantSoon"));
  });

  it("reads the examples out once, and can stop them", () => {
    const out = show({ chatgpt: null, claude: null });
    expect(out.match(/<ul class="co-mq-t" aria-label="Things people ask">/g)).toHaveLength(1);
    expect(out.match(/<ul class="co-mq-t" aria-hidden="true">/g)).toHaveLength(3);
    expect(out).toContain('aria-label="Pause the examples"');
  });

  it("keeps the language of the address in its own links", () => {
    expect(show({ chatgpt: null, claude: null }, "/fr")).toContain('href="/fr"');
    expect(show({ chatgpt: null, claude: null })).toContain('href="/"');
  });
});
