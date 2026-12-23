// Registers the offline helper (public/sw.js) and tells it the page's language. Production only: in development it
// would keep answering for old builds. The staff console never installs.
"use client";
import { useLocale } from "@maple/i18n";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function ServiceWorker() {
  const locale = useLocale();
  const console = usePathname().startsWith("/admin");
  useEffect(() => {
    if (console || process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then((r) => r.active?.postMessage({ type: "language", lang: locale }))
      .catch(() => undefined); // private browsing or an old browser: the site works the same without it
  }, [locale, console]);
  return null;
}
