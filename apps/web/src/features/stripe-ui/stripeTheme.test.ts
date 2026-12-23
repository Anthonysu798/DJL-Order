import { describe, expect, it } from "vitest";
import { connectAppearance, elementsAppearance, readThemeTokens, stripeLocale } from "./stripeTheme.ts";

describe("stripe theme", () => {
  it("reads tokens and falls back when a variable is missing", () => {
    const tokens = readThemeTokens((name) => (name === "--m-ink" ? " #f2f1ec " : ""));
    expect(tokens.ink).toBe("#f2f1ec");
    expect(tokens.surface).toBe("#ffffff");
    expect(tokens.dark).toBe(true);
  });

  it("maps tokens into Elements and Connect appearance", () => {
    const light = readThemeTokens(() => "");
    expect(elementsAppearance(light).theme).toBe("stripe");
    expect(elementsAppearance(light).variables?.colorPrimary).toBe("#1b5a38");
    expect(connectAppearance(light).variables?.buttonPrimaryColorText).toBe("#ffffff");
    expect(connectAppearance(light).variables?.borderRadius).toBe("8px");
  });

  it("maps locales", () => {
    expect(stripeLocale("en-CA")).toBe("en-CA");
    expect(stripeLocale("fr-CA")).toBe("fr-CA");
    expect(stripeLocale("zh-Hans")).toBe("zh");
    expect(stripeLocale("zh-Hant")).toBe("zh-HK");
  });
});
