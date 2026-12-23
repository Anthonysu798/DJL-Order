// M8: the host's locale hint picks the language of text the user reads; odd input is ignored (EC-230).
import { describe, expect, it } from "vitest";
import { hostLocaleOf, requestedLocale, userLocale } from "./userLocale.ts";

describe("host locale hint", () => {
  it("maps BCP 47 tags from _meta['openai/locale'] to a supported locale", () => {
    expect(hostLocaleOf({ "openai/locale": "fr-FR" })).toBe("fr-CA");
    expect(hostLocaleOf({ "openai/locale": "zh-TW" })).toBe("zh-Hant");
    expect(hostLocaleOf({ "openai/locale": "zh-CN" })).toBe("zh-Hans");
    expect(hostLocaleOf({ "openai/locale": "en-US" })).toBe("en-CA");
    expect(hostLocaleOf({ "webplus/i18n": "zh-Hant-HK" })).toBe("zh-Hant");
  });

  it("EC-230: unsupported, non-string, empty or oversized hints are ignored", () => {
    expect(hostLocaleOf({ "openai/locale": "de-DE" })).toBeNull();
    expect(hostLocaleOf({ "openai/locale": 42 })).toBeNull();
    expect(hostLocaleOf({ "openai/locale": "" })).toBeNull();
    expect(hostLocaleOf({ "openai/locale": `fr-${"x".repeat(64)}` })).toBeNull();
    expect(hostLocaleOf({ "openai/locale": { toString: () => "fr" } })).toBeNull();
    expect(hostLocaleOf(undefined)).toBeNull();
  });

  it("an explicit locale argument wins over the hint; nothing at all means en-CA", () => {
    expect(userLocale({ locale: "zh-Hans" }, "fr-CA")).toBe("fr-CA");
    expect(userLocale({ locale: "zh-Hans" })).toBe("zh-Hans");
    expect(userLocale({ locale: null })).toBe("en-CA");
    expect(requestedLocale({ locale: null })).toBeNull();
  });
});
