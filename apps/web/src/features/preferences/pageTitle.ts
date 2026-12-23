// Page <title> in the reader's language (M8): `export const generateMetadata = localizedTitle("shell.nav.menu")`.
import type { MessageKey } from "@maple/i18n";
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { readPreferences } from "./preferences.ts";

export function localizedTitle(key: MessageKey): () => Promise<Metadata> {
  return async () => {
    const { locale } = await readPreferences();
    return { title: getTranslator(locale)(key) };
  };
}
