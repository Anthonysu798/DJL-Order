import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthSplit } from "./index.ts";
import { WALL_COLUMNS, inFirstView, loadsAll, wallMoves, wallPhotoSrc, wallRest, wallStart } from "./wallMotion.ts";

const here = dirname(fileURLToPath(import.meta.url));
const html = (node: ReactNode) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}>{node}</I18nProvider>);
const labels = { home: "DJL Order home", help: "Help", pauseWall: "Pause the photos", playWall: "Play the photos" };

describe("the photo wall's timing", () => {
  it("moves only while nobody paused it and the tab is in front", () => {
    expect(wallMoves({ paused: false, tabHidden: false })).toBe(true);
    expect(wallMoves({ paused: true, tabHidden: false })).toBe(false);
    expect(wallMoves({ paused: false, tabHidden: true })).toBe(false);
    expect(wallMoves({ paused: true, tabHidden: true })).toBe(false);
  });
  it("runs the outer columns up and the middle one down, at the design's three speeds", () => {
    expect(WALL_COLUMNS.map((c) => [c.seconds, c.down])).toEqual([[68, false], [82, true], [60, false]]);
  });
  it("rests each track where its loop opens, so nothing jumps when the animation takes over", () => {
    const starts = WALL_COLUMNS.map(wallStart);
    expect(starts[0]).toBeCloseTo(9 / 68);
    expect(starts[1]).toBeCloseTo(1 - 31 / 82); // a column sliding down is that far from the END of its loop
    expect(WALL_COLUMNS.map(wallRest)).toEqual(["-6.618%", "-31.098%", "-18.333%"]);
  });
  it("loads at once only the two photos a column opens on, then all of them after the page, unless the wall is still", () => {
    const first = WALL_COLUMNS.map((c) => [...c.photos, ...c.photos].flatMap((_, i) => (inFirstView(c, i) ? [i] : [])));
    expect(first).toEqual([[0, 1], [2, 3], [1, 2]]);
    expect(loadsAll({ pageLoaded: false, still: false })).toBe(false);
    expect(loadsAll({ pageLoaded: true, still: false })).toBe(true);
    expect(loadsAll({ pageLoaded: true, still: true })).toBe(false);
  });
  it("has a file for every photo it names", () => {
    const names = WALL_COLUMNS.flatMap((c) => c.photos);
    expect(new Set(names).size).toBe(12);
    for (const name of names) expect(existsSync(join(here, "../../../public", wallPhotoSrc(name)))).toBe(true);
  });
});

describe("the split sign-in page", () => {
  const out = html(<AuthSplit labels={labels}><h1 className="wb-h">Step</h1></AuthSplit>);
  it("is its own root with the site's name, help, and one main that holds the form", () => {
    // React puts preload links for the opening photos ahead of the markup; the page itself starts at its own root.
    expect(out).toContain('<div class="cx m-plain"><div class="wb-au"><div class="wb-au-l"><header class="wb-au-top">');
    expect(out.match(/<link rel="preload" as="image"/g)).toHaveLength(6);
    expect(out).toContain('<a class="wm" aria-label="DJL Order home" href="/">DJL Order</a>');
    expect(out).toMatch(/<a class="wb-au-help" href="\/help"><svg[^]*?<\/svg>Help<\/a>/);
    expect(out.match(/<main/g)).toHaveLength(1);
    expect(out).toContain('<main id="main" data-bare="true" class="wb-au-m"><div class="wb-au-in"><h1 class="wb-h">Step</h1></div></main>');
    expect(out).not.toContain("<footer");
    expect(out).not.toContain("<aside");
  });
  it("keeps the words on screen in the home link's spoken name", () => {
    expect(html(<AuthSplit labels={{ ...labels, home: "DJL Order" }}>x</AuthSplit>)).toContain('<a class="wm" href="/">DJL Order</a>');
    expect(html(<AuthSplit labels={{ ...labels, home: "Home" }}>x</AuthSplit>)).toContain('aria-label="DJL Order, Home"');
  });
  it("draws every photo twice as decoration, with its box kept free and only the opening ones loaded at once", () => {
    const imgs = out.match(/<img[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(24);
    for (const img of imgs) {
      expect(img).toContain('alt=""');
      expect(img).toContain('width="288" height="360"');
      expect(img).toMatch(/src="\/shop\/wall\/cover-[a-z-]+\.jpg"/);
    }
    expect(imgs.filter((img) => img.includes('loading="eager"'))).toHaveLength(6);
    expect(imgs.filter((img) => img.includes('loading="lazy"'))).toHaveLength(18);
    expect(out).toContain('<div class="wb-wall" aria-hidden="true">'); // moving: no data-paused
    expect(out.match(/class="wb-wt down"/g)).toHaveLength(1);
    expect(out).toContain("--wall-s:82s;--wall-at:-31s;--wall-rest:-31.098%");
  });
  it("starts with a pause button named by the page", () => {
    expect(out).toMatch(/<button type="button" class="wb-wp" aria-pressed="false" aria-label="Pause the photos" title="Pause the photos">/);
    expect(out).not.toContain("Play the photos");
  });
  it("draws the foot and the card on the photos only when it is given them", () => {
    const full = html(<AuthSplit labels={labels} footer={<span>Foot</span>} note={<h2>Card</h2>}>x</AuthSplit>);
    expect(full).toContain('<footer class="wb-au-ft"><span>Foot</span></footer>');
    expect(full).toContain('<aside class="wb-au-r">');
    expect(full).toContain('<div class="wb-note"><h2>Card</h2></div>');
  });
});

describe("auth-wall.css", () => {
  const css = readFileSync(join(here, "styles/auth-wall.css"), "utf8").replace(/\/\*[^]*?\*\//g, "");
  it("keeps every rule under .cx in the components layer, with a prefixed keyframe and nothing fixed", () => {
    const rules = css.replace(/@keyframes\s+auth-wall-[\w-]+\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, "").trim();
    expect(rules).toMatch(/^@layer components \{\s*\.cx \{/);
    expect(rules).not.toMatch(/@keyframes/);
    expect(rules).not.toMatch(/@media[^{]*width/);
    expect(rules).not.toMatch(/position:\s*fixed/);
  });
  it("stops the wall and hides its button when less motion is asked for, and pauses by play-state alone", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.wb-wt \{ animation: none[^}]*\}\s*\.wb-wp \{ display: none \}/);
    expect(css).toContain(".wb-wall[data-paused] .wb-wt { animation-play-state: paused }");
  });
});
