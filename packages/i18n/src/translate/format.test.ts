// formatMessage: ICU subset, never throws, values are inert text, bounded cost.
import { describe, expect, it } from "vitest";
import { compileMessage, formatMessage, messageProblem, messageVariables } from "./index.ts";

const items = "{count, plural, =0 {no items} one {# item} other {# items}}";

describe("formatMessage", () => {
  it("interpolates, pluralizes per locale, supports =N, select and nesting", () => {
    expect(formatMessage("Busy · +{minutes} min", { minutes: 20 }, "en-CA")).toBe("Busy · +20 min");
    expect(formatMessage(items, { count: 0 }, "en-CA")).toBe("no items");
    expect(formatMessage(items, { count: 1 }, "en-CA")).toBe("1 item");
    expect(formatMessage(items, { count: 1200 }, "en-CA")).toBe("1,200 items");
    expect(formatMessage(items, { count: 1200 }, "fr-CA").replace(/\s/g, " ")).toBe("1 200 items");
    expect(formatMessage("{kind, select, pickup {Pickup} other {Delivery}}", { kind: "pickup" }, "en-CA")).toBe("Pickup");
    expect(formatMessage("{kind, select, pickup {Pickup} other {Delivery}}", { kind: "nope" }, "en-CA")).toBe("Delivery");
    expect(formatMessage("{k, select, a {{n, plural, one {# A} other {# As}}} other {x}}", { k: "a", n: 2 }, "en-CA")).toBe("2 As");
    expect(formatMessage("{n, plural, other {{who} has # #}}", { n: 3, who: "Sam" }, "en-CA")).toBe("Sam has 3 3");
  });

  it("handles ICU escapes and French apostrophes", () => {
    expect(formatMessage("Use '{'braces'}' here", {}, "en-CA")).toBe("Use {braces} here");
    expect(formatMessage("It''s {x}", { x: "ok" }, "en-CA")).toBe("It's ok");
    expect(formatMessage("l'adresse de {store}", { store: "Boba" }, "fr-CA")).toBe("l'adresse de Boba");
    expect(formatMessage("{n, plural, other {'#' #}}", { n: 4 }, "en-CA")).toBe("# 4");
  });

  it("never throws: malformed messages render raw, missing variables stay visible", () => {
    for (const bad of ["{oops", "oops}", "{n, plural, one {x}}", "{n, plural, one {x} other}", "{n, date}", "{1bad}", "{n, select, a b {x} other {y}}"]) {
      expect(() => formatMessage(bad, { n: 1 }, "en-CA")).not.toThrow();
      expect(formatMessage(bad, { n: 1 }, "en-CA")).toBe(bad);
      expect(messageProblem(bad), bad).not.toBeNull();
    }
    expect(formatMessage("Hi {name}", {}, "en-CA")).toBe("Hi {name}");
    expect(formatMessage(items, {}, "en-CA")).toBe("{count} items");
    expect(formatMessage(items, { count: "abc" }, "en-CA")).toBe("abc items");
    expect(formatMessage("x {n}", { n: 1 }, "xx-not a tag")).toBe("x 1");
  });

  it("variable values are inert text: no ICU re-parsing, markup passes through as text for React to escape", () => {
    const evil = "{count, plural, other {pwned}} <img src=x onerror=alert(1)> # '{'";
    expect(formatMessage("Hi {name}", { name: evil }, "en-CA")).toBe(`Hi ${evil}`);
    expect(formatMessage("{n, plural, other {# for {name}}}", { n: 2, name: "#{n}" }, "en-CA")).toBe("2 for #{n}");
  });

  it("reads only own properties (no prototype reach)", () => {
    expect(formatMessage("{constructor} {toString} {__proto__}", {}, "en-CA")).toBe("{constructor} {toString} {__proto__}");
    const vars = JSON.parse('{"__proto__": {"polluted": "yes"}}') as Record<string, string>;
    expect(formatMessage("{polluted}", vars, "en-CA")).toBe("{polluted}");
  });

  it("lists every variable for parity checks", () => {
    expect(messageVariables("{a} {n, plural, one {{b}} other {{c}}} {k, select, x {{d}} other {}}")).toEqual(["a", "b", "c", "d", "k", "n"]);
  });

  it("compiles once and stays fast on hot paths", () => {
    const msg = "{count, plural, one {# order waiting at {store}} other {# orders waiting at {store}}}";
    expect(compileMessage(msg)).toBe(compileMessage(msg));
    const start = performance.now();
    for (let i = 0; i < 50_000; i++) formatMessage(msg, { count: i % 5, store: "Boba Lab" }, i % 2 ? "fr-CA" : "zh-Hant");
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it("refuses absurdly long messages and keeps the cache bounded", () => {
    const huge = "{a}".repeat(2000);
    expect(formatMessage(huge, { a: "x" }, "en-CA")).toBe(huge);
    for (let i = 0; i < 10_000; i++) compileMessage(`dynamic ${i} {x}`);
    expect(formatMessage("still {x}", { x: "fine" }, "en-CA")).toBe("still fine");
  });
});
