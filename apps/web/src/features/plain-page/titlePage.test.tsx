// TitlePage draws the customer site's title block and one column; what is passed as `side` is extra, beside the column.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlainNote } from "./PlainNote.tsx";
import { TitlePage } from "./TitlePage.tsx";

describe("TitlePage", () => {
  it("is the page's <main>, with one h1 and the lead in the kit's title block", () => {
    const out = renderToStaticMarkup(<TitlePage title="Leave the waitlist" lead="Enter the email you gave us."><form /></TitlePage>);
    expect(out).toContain('<main id="main" class="main wb-pg"><div class="wb-pg-h"><h1>Leave the waitlist</h1><p>Enter the email you gave us.</p></div>');
    expect(out).toContain('<div class="pp-body"><form></form></div>');
    expect(out).not.toContain("pp-cols");
  });
  it("puts the note before the content, the side beside it and the aside after it", () => {
    const out = renderToStaticMarkup(<TitlePage title="Terms" note={<PlainNote tone="warning">Draft</PlainNote>} side={<nav />} aside={<p>Version 1</p>}><p>Text</p></TitlePage>);
    const at = (part: string) => out.indexOf(part);
    expect(at("pp-note")).toBeGreaterThan(at("wb-pg-h"));
    expect(at('<div class="pp-cols"><div class="pp-body">')).toBeGreaterThan(at("pp-note"));
    expect(at('<div class="pp-side"><nav></nav></div>')).toBeGreaterThan(at("pp-body"));
    expect(at('<div class="pp-aside">')).toBeGreaterThan(at("pp-side"));
    expect(out).toContain('<div role="status" class="pp-nt warn">');
  });
});
