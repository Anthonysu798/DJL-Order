// Root layout: locale + theme from the server, i18n provider with the messages this area uses in
// the active locale (M8 A1), global styles.
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { htmlLang, I18nProvider, textDirection } from "@maple/i18n";
import { CATALOGS, messagesForNamespaces } from "@maple/i18n/server";
import { PointerLight, Toaster } from "@maple/ui";
import { headers } from "next/headers";
import { ServiceWorker } from "@/features/installable/index.ts";
import { AREA_HEADER, CUSTOMER_NAMESPACES, LANDING_NAMESPACES, readPreferences, SERVER_ONLY_NAMESPACES } from "@/features/preferences/index.ts";
import "./globals.css";

export const metadata: Metadata = { title: { default: "DJL Order", template: "%s · DJL Order" }, robots: { index: false },
  manifest: "/manifest.webmanifest", appleWebApp: { capable: true, title: "DJL Order", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch.png" } };
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#eff0f3" }, { media: "(prefers-color-scheme: dark)", color: "#0b0c0f" }] };

const EVERYTHING = Object.keys(CATALOGS["en-CA"]).filter((ns) => ns !== "landing" && !SERVER_ONLY_NAMESPACES.some((s) => s === ns));
const WORDS: Readonly<Record<string, readonly string[]>> = { customer: CUSTOMER_NAMESPACES, landing: LANDING_NAMESPACES };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, theme, pseudo } = await readPreferences();
  const namespaces = WORDS[(await headers()).get(AREA_HEADER) ?? ""] ?? EVERYTHING;
  return (
    <html lang={htmlLang(locale)} dir={textDirection(locale)} data-theme={theme === "system" ? undefined : theme} suppressHydrationWarning>
      <body>
        <I18nProvider locale={locale} messages={messagesForNamespaces(locale, namespaces)} pseudo={pseudo}>{children}<Toaster /><PointerLight /><ServiceWorker /></I18nProvider>
      </body>
    </html>
  );
}
