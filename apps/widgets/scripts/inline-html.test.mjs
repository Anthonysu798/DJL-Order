import { describe, expect, it } from "vitest";
import { escapeScript, inlineWidget } from "./inline-html.mjs";

describe("inline-html", () => {
  it("escapes closing script tags inside the bundle", () => {
    expect(escapeScript('a="</script>";b="</SCRIPT"')).toBe('a="<\\/script>";b="<\\/SCRIPT"');
  });

  it("refuses bundles with HTML comment openers", () => {
    expect(() => escapeScript('x="<!--"')).toThrow();
  });

  it("writes one document with inline style and module script, no external references", () => {
    const html = inlineWidget({ name: "cart", js: "console.log(1)", css: "body{color:red}" });
    expect(html).toContain("<style>body{color:red}</style>");
    expect(html).toContain('<script type="module">console.log(1)</script>');
    expect(html).not.toMatch(/\s(src|href)=/);
  });
});
