import { describe, expect, it } from "vitest";
import { CATALOGS } from "./catalogs.ts";
import { TERMS_VERSION, termsText, type TermsVersion } from "./termsVersion.ts";

const old = (body: string) => Object.fromEntries(Object.entries(CATALOGS).map(([l, c]) => [l, { legal: { ...c.legal, terms: { ...c.legal.terms, lead: `${l}: ${body}` } } }])) as NonNullable<TermsVersion["text"]>;
const VERSIONS = [{ version: "v3" }, { version: "v2", text: old("two") }, { version: "v1" }] as const;
const lead = (v: string | undefined, locale: "en-CA" | "zh-Hant" = "en-CA") => {
  const r = termsText(v, locale, undefined, VERSIONS);
  return [r.state, r.version, r.t("legal.terms.lead")];
};
const now = CATALOGS["en-CA"].legal.terms.lead;

describe("the terms a receipt names (S6)", () => {
  it("shows the words of that version, in the reader's language", () => {
    expect(lead("v2")).toEqual(["OLDER", "v2", "en-CA: two"]);
    expect(lead("v2", "zh-Hant")[2]).toBe("zh-Hant: two");
  });
  it("says a version is older when its words are gone, and shows today's", () => {
    expect(lead("v1")).toEqual(["OLDER_GONE", "v1", now]);
  });
  it("an unknown version, none, or the newest gives the current text", () => {
    for (const v of ["nope", "", undefined, "v3"]) expect(lead(v)).toEqual(["CURRENT", "v3", now]);
  });
  it("fits the order's column", () => {
    expect(TERMS_VERSION.length).toBeLessThanOrEqual(20);
  });
});
