// /d — the restaurant's own driver opens this from a text (05 §5, DLV-016). The one-delivery secret is in the fragment
// (#t=), which only the browser sees, so the server renders an empty shell. Never indexed, never sent as a Referer.
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { DriverPage } from "@/features/driver-page/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("driver.page.title"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

export default function Page() {
  return <DriverPage />;
}
