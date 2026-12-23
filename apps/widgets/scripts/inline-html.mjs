// Turns one widget's emitted JS and CSS into a single self-contained HTML document (06 §8: no external requests).
// The static #root holds a CSS-only skeleton so something useful paints before the script runs (< 100 ms).

const SKELETON = '<div class="w-boot" aria-busy="true"><div></div><div></div><div></div></div>';

/** Inline <script> bodies end at the first "</script"; the HTML parser also treats "<!--" specially inside scripts. */
export function escapeScript(js) {
  const escaped = js.replace(/<\/(script)/gi, "<\\/$1");
  if (/<!--/.test(escaped)) throw new Error("bundle contains '<!--'; refusing to inline it into a <script> element");
  return escaped;
}

export function escapeStyle(css) {
  return css.replace(/<\/(style)/gi, "<\\/$1");
}

export function inlineWidget({ name, js, css }) {
  return [
    "<!doctype html>",
    '<html lang="en-CA">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light dark">',
    `<title>DJL Order ${name}</title>`,
    `<style>${escapeStyle(css)}</style>`,
    "</head>",
    "<body>",
    `<div id="root">${SKELETON}</div>`,
    `<script type="module">${escapeScript(js)}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}
