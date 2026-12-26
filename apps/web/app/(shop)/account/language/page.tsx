// /account/language — the language of the site, for anyone (signed in or not). The preview's words are worked out here,
// on the server, because the browser is only sent the messages of the language it is in.
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { LanguagePane, languagePreviews } from "@/features/account-prefs/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";

const title = localizedTitle("lang.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default function Page() {
  return <SettingsFrame current="language"><LanguagePane previews={languagePreviews(getTranslator)} /></SettingsFrame>;
}
