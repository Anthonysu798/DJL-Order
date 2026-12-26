// CAT-016: what the photo field refuses before anything is sent, and what it draws with and without a photo. Dropping,
// pasting and the upload itself run in a browser; the server side is packages/testing/test/menuImages.int.test.ts.
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhotoField, photoProblem } from "./PhotoField.tsx";

const OURS = `/v1/menu-images/${"a".repeat(64)}.jpg`;
const draw = (value: string | null, locale: "en-CA" | "fr-CA" | "zh-Hans" | "zh-Hant" = "en-CA") => renderToStaticMarkup(
  <I18nProvider locale={locale} messages={messagesFor(locale)}>
    <PhotoField value={value} name="Milk tea" src={(url) => `/own${url}`} onUpload={async () => OURS} onChange={() => undefined} />
  </I18nProvider>);

describe("PhotoField", () => {
  it("refuses the wrong kind of file and one over 10 MB before sending", () => {
    expect(photoProblem({ type: "application/pdf", size: 10 })).toBe("wrongType");
    expect(photoProblem({ type: "image/gif", size: 10 })).toBe("wrongType");
    expect(photoProblem({ type: "", size: 10 })).toBe("wrongType");
    expect(photoProblem({ type: "image/jpeg", size: 10 * 1024 * 1024 + 1 })).toBe("tooBig");
    expect(photoProblem({ type: "image/webp", size: 10 * 1024 * 1024 })).toBeNull();
    expect(photoProblem({ type: "image/png", size: 1 })).toBeNull();
  });

  it("without a photo: a labelled file input for pictures only, the hint, and no Remove", () => {
    const html = draw(null);
    expect(html).toMatch(/<input[^>]*type="file"[^>]*accept="image\/jpeg,image\/png,image\/webp"/);
    expect(html).toMatch(/<input[^>]*aria-labelledby="[^"]+"[^>]*aria-describedby="[^"]+"/);
    expect(html).toContain("Add a photo of this dish");
    expect(html).toContain("Upload only photos you own or may use.");
    expect(html).not.toContain("Remove photo");
    expect(html).not.toContain("<img");
  });

  it("with a photo: the picture with a description, Replace and Remove", () => {
    const html = draw(OURS);
    expect(html).toContain(`<img src="/own${OURS}" alt="Photo of Milk tea"`);
    expect(html).toContain("Replace");
    expect(html).toContain("Remove photo");
  });

  it.each(["fr-CA", "zh-Hans", "zh-Hant"] as const)("has its words in %s", (locale) => {
    expect(draw(OURS, locale)).not.toMatch(/menu\.photo\./);
  });
});
