/* global Buffer, console, URL */
// pnpm --filter @maple/app-widgets build — one Vite build per widget (each bundle self-contained: its own React and
// bridge, no shared chunks), then inline JS + CSS into apps/mcp/static/widgets/<name>.v1.html for the MCP server.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { inlineWidget } from "./inline-html.mjs";

const WIDGETS = ["restaurant-list", "menu", "cart", "checkout-card", "order-tracker"];
const VERSION = "v1"; // 06 §8: URIs are versioned; bump on breaking changes (and in apps/mcp resources)
const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = fileURLToPath(new URL("../../mcp/static/widgets/", import.meta.url));
const SIZE_BUDGET = 250 * 1024;

async function buildOne(name) {
  const dist = `${root}dist/${name}`;
  await build({
    configFile: false,
    root,
    logLevel: "warn",
    publicDir: false,
    base: "./",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir: dist,
      emptyOutDir: true,
      target: "es2022",
      cssCodeSplit: false,
      modulePreload: false,
      assetsInlineLimit: () => true,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 1024, // React + the MCP Apps SDK; this script prints the real size of each file
      rolldownOptions: {
        input: `${root}src/widgets/${name}/main.tsx`,
        output: { format: "es", entryFileNames: "widget.js", assetFileNames: "widget[extname]", codeSplitting: false },
        // @maple/i18n's React provider carries "use client" for Next.js; it means nothing in a widget bundle.
        onwarn(warning, warn) {
          if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
        },
      },
    },
  });
  const files = readdirSync(dist);
  const extra = files.filter((f) => f !== "widget.js" && f !== "widget.css");
  if (extra.length) throw new Error(`${name}: unexpected emitted files ${extra.join(", ")} (everything must be inlined)`);
  const js = readFileSync(`${dist}/widget.js`, "utf8");
  const css = files.includes("widget.css") ? readFileSync(`${dist}/widget.css`, "utf8") : "";
  const html = inlineWidget({ name, js, css });
  const file = `${outDir}${name}.${VERSION}.html`;
  writeFileSync(file, html);
  const bytes = Buffer.byteLength(html);
  const gz = gzipSync(html).byteLength;
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  console.log(`${name}.${VERSION}.html  ${kb(bytes)} (gzip ${kb(gz)})${bytes > SIZE_BUDGET ? "  over the 250 KB raw budget" : ""}`);
}

mkdirSync(outDir, { recursive: true });
for (const name of WIDGETS) await buildOne(name);
