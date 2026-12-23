import { describe, expect, it } from "vitest";
import { withoutLocalePrefix } from "./LanguagePicker.tsx";

describe("withoutLocalePrefix", () => {
  it("drops a locale prefix so the chosen cookie language applies", () => {
    expect(withoutLocalePrefix("/zh/c/1")).toBe("/c/1");
    expect(withoutLocalePrefix("/zh-hant")).toBe("/");
    expect(withoutLocalePrefix("/FR/o/9")).toBe("/o/9");
  });
  it("keeps other paths and never yields a protocol-relative path", () => {
    expect(withoutLocalePrefix("/c/zh")).toBe("/c/zh");
    expect(withoutLocalePrefix("/m")).toBe("/m");
    expect(withoutLocalePrefix("/zh//evil.example")).toBe("/evil.example");
  });
});
