import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { KitField, KitSwitch } from "./index.ts";

describe("KitField", () => {
  it("ties the label and the note to the input, and always has a placeholder for the float", () => {
    const out = renderToStaticMarkup(<KitField label="Postal code" hint="Like A1A 1A1" name="postal" />);
    const id = /<input id="([^"]+)"/.exec(out)?.[1];
    expect(id).toBeTruthy();
    expect(out).toContain('placeholder=" "');
    expect(out).toContain(`aria-describedby="${id}-note"`);
    expect(out).toContain(`<div id="${id}-note"><p class="hint">Like A1A 1A1</p></div>`);
    expect(out).toContain('<span class="fl-l">Postal code</span>');
    expect(out).not.toContain("aria-invalid");
  });
  it("shows an error in place of the hint and marks the input invalid", () => {
    const out = renderToStaticMarkup(<KitField label="Phone" prefix="+1" hint="We text a code" error="Enter 10 digits" />);
    expect(out).toContain('<label class="fl pre bad">');
    expect(out).toContain('aria-invalid="true"');
    expect(out).toMatch(/<p class="err" role="alert"><svg[^]*<\/svg>Enter 10 digits<\/p>/);
    expect(out).not.toContain("We text a code");
  });
});

describe("KitSwitch", () => {
  it("is a switch button that reports the other state when pressed", () => {
    const onChange = vi.fn();
    const out = renderToStaticMarkup(<KitSwitch checked label="Order updates" onChange={onChange} className="x" />);
    expect(out).toBe('<button type="button" role="switch" aria-checked="true" aria-label="Order updates" class="sw x"></button>');
    const button = KitSwitch({ checked: true, onChange }) as { props: { onClick: () => void } };
    button.props.onClick();
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe("kit.css", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const sheets = [join(here, "kit.css"), join(here, "../shop-shell/shell.css")].map((f) => readFileSync(f, "utf8"));
  it("keeps every rule under .cx in the components layer, with prefixed keyframes and nothing fixed in the page", () => {
    for (const css of sheets) {
      const rules = css.replace(/\/\*[^]*?\*\//g, "").replace(/@keyframes\s+cx-[\w-]+\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, "").trim();
      expect(rules).toMatch(/^@layer components \{\s*\.cx \{/);
      expect(rules).not.toMatch(/@keyframes/); // one without the cx- prefix would be left over
      expect(rules).not.toMatch(/@media[^{]*width/);
    }
    // The only fixed box is the dialog's veil, which is drawn in a portal outside the page root.
    expect(sheets.join("\n").replace(/\/\*[^]*?\*\//g, "").match(/position:\s*fixed/g) ?? []).toHaveLength(1);
  });
});
