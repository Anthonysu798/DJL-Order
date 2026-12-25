// Customer site, new look: account settings: language (/account/language). The names of the languages themselves are
// not here: each is always written in itself (LOCALE_NAMES). `name.*` is the same language named for the reader.
export const lang = {
  title: "Language",
  lead: "The language for this site and for messages about your orders.",
  draft: "Draft translation",
  name: { enCA: "English (Canada)", frCA: "French (Canada)", zhHans: "Chinese (Simplified)", zhHant: "Chinese (Traditional)" },
  currency: "Prices are always in Canadian dollars, whichever language you pick.",
  failed: "The language did not change. Check your connection and try again.",
  preview: { title: "Preview", label: "Preview of DJL Order in {language}" },
} as const;
