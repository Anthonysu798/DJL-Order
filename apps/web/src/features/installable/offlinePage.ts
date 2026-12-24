// The page the offline helper shows: one self-contained file, no scripts, no fonts or images to fetch, readable in
// light and dark. Colours are the design tokens' values (packages/ui/src/styles/tokens.css).
import { htmlLang, type Locale } from "@maple/i18n";
import { getTranslator } from "@maple/i18n/server";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function offlinePage(locale: Locale): string {
  const t = getTranslator(locale);
  return `<!doctype html>
<html lang="${htmlLang(locale)}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${escape(t("common.offlinePage.title"))} · DJL Order</title>
<style>
:root{color-scheme:light dark;--bg:#ffffff;--ink:#15161b;--muted:#595d68}
@media (prefers-color-scheme:dark){:root{--bg:#14161a;--ink:#f3f4f6;--muted:#9b9fab}}
body{margin:0;min-height:100vh;display:grid;align-content:center;box-sizing:border-box;padding:24px;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{width:100%;max-width:440px;margin:0 auto}h1{margin:0 0 8px;font-size:28px;line-height:1.2;letter-spacing:-.01em;font-weight:500}p{margin:0 0 24px;color:var(--muted)}
a{display:inline-flex;align-items:center;min-height:48px;padding:0 24px;border-radius:8px;background:#c2410c;color:#fff;font-weight:500;text-decoration:none}
a:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
</style>
</head>
<body><main><h1>${escape(t("common.offlinePage.title"))}</h1><p>${escape(t("common.offlinePage.body"))}</p><a href="">${escape(t("common.actions.retry"))}</a></main></body>
</html>
`;
}
