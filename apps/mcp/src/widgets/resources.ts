// MCP Apps UI resources (specs/06 §8). The HTML is built by apps/widgets into apps/mcp/static/widgets/ as one
// self-contained file per widget. Widgets make no network calls (connectDomains empty) and load no remote images yet.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/server";

export type WidgetName = "restaurant-list" | "menu" | "cart" | "checkout-card" | "order-tracker";

export const WIDGET_NAMES: readonly WidgetName[] = ["restaurant-list", "menu", "cart", "checkout-card", "order-tracker"];
export const WIDGET_MIME = "text/html;profile=mcp-app";
const VERSION = "v1"; // bump on breaking changes to the data a widget reads (06 §8)
const MAX_HTML_BYTES = 1_000_000;

export function widgetUri(name: WidgetName): string {
  return `ui://maple/${name}.${VERSION}.html`;
}

/** Reads the built widgets once at start. Missing files are skipped: tools then return data without a widget. */
export function loadWidgets(dir = fileURLToPath(new URL("../../static/widgets/", import.meta.url))): ReadonlyMap<string, string> {
  const widgets = new Map<string, string>();
  for (const name of WIDGET_NAMES) {
    const file = `${dir}${name}.${VERSION}.html`;
    if (!existsSync(file)) continue;
    const html = readFileSync(file, "utf8");
    if (Buffer.byteLength(html) <= MAX_HTML_BYTES) widgets.set(name, html);
  }
  return widgets;
}

const resourceMeta = (domain: string | undefined) => ({
  ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true, ...(domain ? { domain } : {}) },
  "openai/widgetPrefersBorder": true,
});

export function registerWidgets(server: McpServer, widgets: ReadonlyMap<string, string>, domain?: string): void {
  const meta = resourceMeta(domain);
  for (const name of WIDGET_NAMES) {
    const html = widgets.get(name);
    if (html === undefined) continue;
    const uri = widgetUri(name);
    server.registerResource(name, uri, { title: `DJL Order ${name}`, mimeType: WIDGET_MIME, _meta: meta }, async () => ({
      contents: [{ uri, mimeType: WIDGET_MIME, text: html, _meta: meta }],
    }));
  }
}
