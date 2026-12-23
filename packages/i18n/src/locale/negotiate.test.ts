// Locale detection from untrusted inputs (07 §8 precedence, M8 A5).
import { describe, expect, it } from "vitest";
import { htmlLang, localeFromPrefix, localePrefix, LOCALES, matchLanguageTag, negotiateLocale, resolveLocale } from "./index.ts";

describe("negotiateLocale", () => {
  it("maps languages, scripts and regions", () => {
    expect(negotiateLocale("zh-CN,zh;q=0.9,en;q=0.8")).toBe("zh-Hans");
    for (const tag of ["zh-TW", "zh-HK", "zh-MO", "zh-Hant", "zh-Hant-CA", "zh_TW", "yue", "yue-Hant-HK"]) expect(negotiateLocale(tag), tag).toBe("zh-Hant");
    expect(negotiateLocale("zh-Hans-HK")).toBe("zh-Hans");
    expect(negotiateLocale("fr-FR")).toBe("fr-CA");
    expect(negotiateLocale("EN-gb")).toBe("en-CA");
    expect(negotiateLocale("de-DE, ja")).toBe("en-CA");
    expect(negotiateLocale("*")).toBe("en-CA");
    expect(negotiateLocale(null)).toBe("en-CA");
  });

  it("honours q-values, ignores q=0 and malformed weights, keeps order on ties", () => {
    expect(negotiateLocale("en;q=0.5, fr;q=0.9")).toBe("fr-CA");
    expect(negotiateLocale("fr;q=0, zh")).toBe("zh-Hans");
    expect(negotiateLocale("fr;q=abc, zh;q=0.1")).toBe("zh-Hans");
    expect(negotiateLocale("fr;q=2, en;q=0.4")).toBe("en-CA");
    expect(negotiateLocale("zh-TW, fr")).toBe("zh-Hant");
  });

  it("stays fast and safe on hostile headers", () => {
    const bomb = `${"x-very-long-tag-that-is-not-a-language;q=0.9,".repeat(20_000)}fr`;
    const start = performance.now();
    expect(negotiateLocale(bomb)).toBe("en-CA"); // the real tag is past the length cap
    expect(negotiateLocale(",,,;;;=q==;q=,")).toBe("en-CA");
    expect(negotiateLocale("\u0000zh\r\n")).toBe("en-CA");
    expect(performance.now() - start).toBeLessThan(50);
  });

  it("matchLanguageTag rejects non-languages", () => {
    for (const t of ["", "z", "../../etc", "<script>", "zhx", "english"]) expect(matchLanguageTag(t), t).toBeNull();
  });
});

describe("URL prefixes", () => {
  it("round-trips every locale and is case-insensitive", () => {
    for (const l of LOCALES) expect(localeFromPrefix(localePrefix(l))).toBe(l);
    expect(localeFromPrefix("ZH-HANT")).toBe("zh-Hant");
    expect(localeFromPrefix("Fr")).toBe("fr-CA");
  });

  it("does not treat route segments or junk as locales", () => {
    for (const s of ["c", "o", "m", "zhx", "en-us", "", "..", "%7A%68", "zh-hans-cn", undefined]) expect(localeFromPrefix(s), String(s)).toBeNull();
  });
});

describe("resolveLocale", () => {
  it("applies prefix > cookie > account > Accept-Language > en-CA", () => {
    expect(resolveLocale({ prefix: "fr-CA", cookie: "zh-Hans", account: "zh-Hant", acceptLanguage: "en" })).toBe("fr-CA");
    expect(resolveLocale({ cookie: "zh-Hans", account: "zh-Hant", acceptLanguage: "en" })).toBe("zh-Hans");
    expect(resolveLocale({ account: "zh-Hant", acceptLanguage: "en" })).toBe("zh-Hant");
    expect(resolveLocale({ acceptLanguage: "fr" })).toBe("fr-CA");
    expect(resolveLocale({})).toBe("en-CA");
  });

  it("skips invalid values instead of trusting them", () => {
    expect(resolveLocale({ prefix: "../../", cookie: "en-XA", account: "<b>", acceptLanguage: "zh-TW" })).toBe("zh-Hant");
    expect(resolveLocale({ cookie: "__proto__" })).toBe("en-CA");
  });

  it("html lang carries script and region", () => {
    expect(htmlLang("zh-Hant")).toBe("zh-Hant-CA");
    expect(htmlLang("fr-CA")).toBe("fr-CA");
  });
});
