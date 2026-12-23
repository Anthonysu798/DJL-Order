// Catalog integrity for every locale (07 §8, M8): same keys as en-CA, every message compiles, same variables, no markup
// or invisible characters (catalogs are rendered as text, but a stray bidi/zero-width char can spoof a price or a name).
import { describe, expect, it } from "vitest";
import { LOCALES, MACHINE_DRAFTED } from "./locale/index.ts";
import { CATALOGS } from "./messages/index.ts";
import { flattenCatalog, messageProblem, messageVariables } from "./translate/index.ts";

const source = flattenCatalog(CATALOGS["en-CA"]);
const sourceKeys = Object.keys(source).sort();
// Built from code points so the source holds no control characters (no-control-regex).
const INVISIBLE = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(8)}${String.fromCharCode(11, 12)}${String.fromCharCode(14)}-${String.fromCharCode(31)}\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]`);

describe.each(LOCALES)("catalog %s", (locale) => {
  const flat = flattenCatalog(CATALOGS[locale]);

  it("has exactly the en-CA keys", () => {
    expect(Object.keys(flat).sort()).toEqual(sourceKeys);
  });

  it("every message compiles and reads the same variables as en-CA", () => {
    for (const key of sourceKeys) {
      const message = flat[key] ?? "";
      expect(messageProblem(message), `${locale} ${key}`).toBeNull();
      expect(messageVariables(message), `${locale} ${key}`).toEqual(messageVariables(source[key] ?? ""));
    }
  });

  it("no empty strings, markup, markdown links or invisible characters", () => {
    for (const [key, message] of Object.entries(flat)) {
      expect(message.trim().length, `${locale} ${key}`).toBeGreaterThan(0);
      expect(message, `${locale} ${key}`).not.toMatch(/<\/?[a-z][^>]*>/i);
      expect(message, `${locale} ${key}`).not.toMatch(/\]\(|https?:\/\//i);
      expect(INVISIBLE.test(message), `${locale} ${key} has an invisible character`).toBe(false);
    }
  });

  it("Traditional catalog uses no Simplified-only characters", () => {
    if (locale !== "zh-Hant") return;
    const simplifiedOnly = /[们这说时问题设账户订单图号价钱选择删编辑关闭开发现务认证经营业营态联系变换读写费税饮馆单项]/;
    for (const [key, message] of Object.entries(flat)) expect(simplifiedOnly.test(message), `${key}: ${message}`).toBe(false);
  });
});

describe("locale registry", () => {
  it("every locale has a catalog and drafted locales are flagged, never the source", () => {
    for (const l of LOCALES) expect(CATALOGS[l]).toBeTruthy();
    expect(MACHINE_DRAFTED.has("en-CA")).toBe(false);
    expect(MACHINE_DRAFTED.has("zh-Hant")).toBe(true);
  });

  it("`{count}` sentences use plural rules so no locale reads '1 items'", () => {
    // A bare number is fine where no noun follows it ("Keep 2", "Choose up to 3", "1 of 4 digits").
    const NUMBER_ONLY = new Set(["agent.widget.chooseUpTo", "board.changes.keep", "board.pickup.entered", "menu.groupRule.exactly", "menu.groupRule.upTo", "shop.item.chooseCount", "shop.item.chooseUpTo", "today.charts.lastWeek", "today.store.draftCount"]);
    const bare = sourceKeys.filter((k) => !NUMBER_ONLY.has(k) && /\{count\}/.test(source[k] ?? "") && !/\{count, plural/.test(source[k] ?? ""));
    expect(bare).toEqual([]);
  });
});
