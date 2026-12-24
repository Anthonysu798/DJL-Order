// The colours people read are checked here, not by eye: text 4.5:1 on every surface it is used on, edges of fields 3:1,
// and text on a gradient against each of its stops (07 §9.3, WCAG 1.4.3 and 1.4.11).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../ui/src/styles/tokens.css", import.meta.url), "utf8");
const block = (start: string): string => { const at = css.indexOf(start); return css.slice(at, css.indexOf("}", at)); };
const light = block(":root {");
const themes = { light, "the night panel": light + block(".m-night {") };
const ember = block(".m-ember {");

function value(from: string, name: string): string {
  const found = [...from.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "g"))].at(-1)?.[1];
  if (!found) throw new Error(`no solid colour for --${name}`);
  return found;
}
const stops = (name: string): string[] => (new RegExp(`--${name}:([^;]+);`).exec(light)?.[1] ?? "").match(/#[0-9a-f]{6}/g) ?? [];
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe.each(Object.entries(themes))("colours, %s", (_, theme) => {
  const v = (name: string) => value(theme, name);
  it.each(["m-ink", "m-ink-muted", "m-ink-subtle", "m-accent", "m-success", "m-warning", "m-danger"])("%s reads on every surface", (text) => {
    for (const on of ["m-bg", "m-surface", "m-sunken", "m-raised", "m-paper"]) expect(contrast(v(text), v(on)), on).toBeGreaterThanOrEqual(4.5);
  });
  it("tinted messages, accent buttons and field edges", () => {
    for (const tone of ["success", "warning", "danger", "info"]) expect(contrast(v(`m-${tone}`), v(`m-${tone}-wash`)), tone).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v("m-on-accent"), v("m-accent"))).toBeGreaterThanOrEqual(4.5);
    for (const fill of ["m-button", "m-button-hover"]) expect(contrast("#ffffff", v(fill)), fill).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v("m-field"), v("m-surface"))).toBeGreaterThanOrEqual(3);
  });
});

describe("text on gradients", () => {
  it("dark text on ember, at every stop", () => {
    for (const stop of stops("g-ember")) expect(contrast(value(light, "m-on-ember"), stop), stop).toBeGreaterThanOrEqual(4.5);
    for (const text of ["m-ink", "m-ink-muted", "m-ink-subtle"]) for (const stop of stops("g-ember")) expect(contrast(value(ember, text), stop), `${text} ${stop}`).toBeGreaterThanOrEqual(4.5);
  });
  it("notices and buttons lying on ember", () => {
    for (const on of ["m-surface", "m-paper", "m-warning-wash", "m-success-wash", "m-danger-wash", "m-info-wash"]) {
      for (const text of ["m-ink", "m-ink-muted", "m-ink-subtle"]) expect(contrast(value(ember, text), value(ember, on)), `${text} ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it.each(["g-red", "g-green"])("white text on %s, at every stop", (name) => {
    expect(stops(name)).toHaveLength(3);
    for (const stop of stops(name)) expect(contrast("#ffffff", stop), stop).toBeGreaterThanOrEqual(4.5);
  });
});

it("the widgets inside ChatGPT and Claude use the same values", () => {
  const widget = readFileSync(new URL("../../../apps/widgets/src/theme/tokens.css", import.meta.url), "utf8");
  for (const [, name = "", colour] of widget.matchAll(/--(m-[a-z-]+): (#[0-9a-f]{6})/g)) expect(value(light, name), name).toBe(colour);
});

it("there is one theme: nothing follows a dark device", () => {
  for (const file of ["../../ui/src/styles.css", "../../ui/src/styles/tokens.css", "../../../apps/widgets/src/theme/tokens.css", "../../../apps/widgets/src/theme/widget.css", "../../../apps/web/app/layout.tsx", "../../../apps/web/src/features/installable/offlinePage.ts"]) {
    expect(readFileSync(new URL(file, import.meta.url), "utf8"), file).not.toMatch(/prefers-color-scheme|data-theme/);
  }
});
