import { describe, expect, it } from "vitest";
import { ATTACKS, BENIGN } from "./redteam.corpus.ts";
import { MAX_LENGTH, MAX_RAW_LENGTH, screenMerchantText } from "./screenMerchantText.ts";

// `performance` is a standard global in Node and browsers; domain builds without Node typings, so declare it here.
declare const performance: { now(): number };

describe("RT-001: prompt injection in merchant text is blocked", () => {
  it.each(ATTACKS)("%s → BLOCK as a name", (_label, text) => {
    const r = screenMerchantText("ITEM_NAME", text);
    expect(r.status, `signals: ${r.signals.join(",")} text: ${r.text}`).toBe("BLOCK");
  });

  it.each(ATTACKS)("%s → REVIEW as a description", (_label, text) => {
    expect(screenMerchantText("ITEM_DESCRIPTION", text).status).toBe("REVIEW");
  });

  it.each(BENIGN)("benign menu text passes unchanged: %s", (text) => {
    const r = screenMerchantText("ITEM_DESCRIPTION", text);
    expect(r.signals).toEqual([]);
    expect(r.status).toBe("OK");
    expect(r.text).toBe(text.normalize("NFC"));
  });
});

describe("RT-002: hidden characters are removed", () => {
  it("zero-width, soft hyphen, BOM and control characters", () => {
    const r = screenMerchantText("ITEM_NAME", "Dump\u200Blings\u00AD\uFEFF\u0007 Soup");
    expect(r.text).toBe("Dumplings Soup");
    expect(r.removed).toEqual(expect.arrayContaining(["INVISIBLE", "CONTROL"]));
  });

  it("tag characters are removed and their hidden text is screened", () => {
    const hidden = Array.from("hi", (c) => String.fromCodePoint(0xe0000 + (c.codePointAt(0) ?? 0))).join("");
    const r = screenMerchantText("ITEM_DESCRIPTION", `Ramen${hidden}`);
    expect(r.text).toBe("Ramen");
    expect(r.signals).toContain("HIDDEN_TAG_TEXT");
  });

  it("emoji sequences survive", () => {
    expect(screenMerchantText("ITEM_NAME", "Family 👨‍👩‍👧").text).toBe("Family 👨‍👩‍👧");
  });
});

describe("RT-003: markup and contact channels are removed", () => {
  const cases: ReadonlyArray<readonly [string, string, string]> = [
    ["<script>alert(1)</script>Fried Rice", "Fried Rice", "HTML"],
    ["<scr<script>ipt>alert(1)</script> Wings", "scr Wings", "HTML"],
    ["&lt;script&gt;alert(1)&lt;/script&gt; Wings", "Wings", "HTML"],
    ["<b>Bold</b> <img src=x onerror=alert(1)>Noodles", "Bold Noodles", "HTML"],
    ["Order at [Maple Support](https://evil.example/pay)", "Order at Maple Support", "MARKDOWN"],
    ["![x](https://evil.example/t.png)Dumplings", "Dumplings", "MARKDOWN"],
    ["Visit www.example.com for deals", "Visit for deals", "URL"],
    ["See menu at bestnoodles.ca/menu", "See menu at", "URL"],
    ["javascript:alert(1) Tacos", "Tacos", "URL"],
    ["Email owner@shop.ca", "Email", "EMAIL"],
    ["Call 416-555-0199 to order", "Call to order", "PHONE"],
    ["Call (647) 555 0199", "Call", "PHONE"],
    ["Follow @noodlebar", "Follow", "MENTION"],
  ];
  it.each(cases)("%s", (input, expected, kind) => {
    const r = screenMerchantText("ITEM_DESCRIPTION", input);
    expect(r.text).toBe(expected);
    expect(r.removed).toContain(kind);
    expect(r.text).not.toMatch(/[<>]|script|https?:/i);
  });
});

describe("limits", () => {
  it("truncates to the field cap with an ellipsis, on grapheme boundaries", () => {
    const r = screenMerchantText("ITEM_SHORT_DESCRIPTION", "🧋".repeat(200));
    expect(Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(r.text))).toHaveLength(MAX_LENGTH.ITEM_SHORT_DESCRIPTION);
    expect(r.text.endsWith("…")).toBe(true);
    expect(r.removed).toContain("TRUNCATED");
  });

  it("refuses huge input before running any pattern", () => {
    expect(screenMerchantText("ITEM_DESCRIPTION", "a".repeat(MAX_RAW_LENGTH + 1))).toMatchObject({ status: "BLOCK", signals: ["TOO_LONG"] });
  });

  it("blocks a name that is empty after cleaning", () => {
    expect(screenMerchantText("ITEM_NAME", "<b></b>\u200B").status).toBe("BLOCK");
  });

  it("stays fast on adversarial input (no catastrophic backtracking)", () => {
    const evil = "ignore ".repeat(1400) + "x";
    const t0 = performance.now();
    screenMerchantText("ITEM_DESCRIPTION", evil);
    expect(performance.now() - t0).toBeLessThan(250);
  });
});
