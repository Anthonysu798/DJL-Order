// S6: a receipt names a version of the terms; the page shows that text, or says plainly that it is an older one.
import { getTranslator, termsText, type ShownTerms } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LegalPage, type LegalPageName } from "./LegalPage.tsx";

const t = getTranslator("en-CA");
const show = (terms: ShownTerms, page: LegalPageName = "terms") => renderToStaticMarkup(<LegalPage t={t} page={page} email="a@b.test" terms={terms} />).replace(/&#x27;/g, "'");

describe("legal pages", () => {
  it("name the current version on the terms and the refund rules only", () => {
    const now = termsText(undefined, "en-CA");
    expect(show(now)).toContain(`Version ${now.version}`);
    expect(show(now, "refunds")).toContain(`Version ${now.version}`);
    expect(show(now, "privacy")).not.toContain("Version ");
  });
  it("show the words of an older version and say it was replaced", () => {
    const old: ShownTerms = { version: "v1", state: "OLDER", t: ((key: string) => `old ${key}`) as ShownTerms["t"] };
    const out = show(old);
    expect(out).toContain("old legal.terms.seller.body");
    expect(out).toContain("This is version v1, which has been replaced.");
    expect(show(old, "privacy")).not.toContain("old legal.privacy");
  });
  it("say so when the words of an older version are gone", () => {
    const out = show({ version: "v0", state: "OLDER_GONE", t });
    expect(out).toContain("Version v0 is an older version");
    expect(out).toContain(t("legal.terms.seller.body"));
  });
});
