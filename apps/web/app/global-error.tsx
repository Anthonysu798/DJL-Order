// Last resort when the root layout itself failed: no provider and no cookies, so the language comes from the browser
// and the copy from the small agent catalog (no dashboard catalogs in this chunk). No styles beyond inline basics.
"use client";
import { getAgentTranslator, htmlLang, negotiateLocale } from "@maple/i18n/agent";

export default function GlobalError({ reset }: { readonly error: Error & { digest?: string }; readonly reset: () => void }) {
  const locale = negotiateLocale(typeof navigator === "undefined" ? null : navigator.languages.join(","));
  const t = getAgentTranslator(locale);
  return (
    <html lang={htmlLang(locale)}>
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "48px 24px", maxWidth: 560 }}>
        <main role="alert">
          <h1 style={{ fontSize: 24, fontWeight: 500 }}>{t("agent.widget.error")}</h1>
          <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 16px", fontSize: 15, marginTop: 16 }}>{t("agent.widget.retry")}</button>
        </main>
      </body>
    </html>
  );
}
