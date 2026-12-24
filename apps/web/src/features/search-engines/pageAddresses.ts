// For a public page's metadata: its address in every language, absolute once the site has one.
import type { Metadata } from "next";
import { readPreferences } from "../preferences/index.ts";
import { languageAlternates } from "./alternates.ts";
import { publicOrigin } from "./origin.ts";

export async function pageAddresses(path: string): Promise<Pick<Metadata, "alternates" | "metadataBase">> {
  const { locale } = await readPreferences(), origin = publicOrigin();
  return { alternates: languageAlternates(path, locale), ...(origin ? { metadataBase: origin } : {}) };
}
