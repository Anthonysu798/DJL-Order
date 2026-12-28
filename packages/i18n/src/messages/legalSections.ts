// The sections of each legal text in reading order: the pages under /legal and the copy in the receipt email show the same ones.
export const LEGAL_PAGES = {
  terms: ["seller", "platform", "price", "charge", "cancel", "delivery", "allergens", "assistants", "fairUse", "law"],
  privacy: ["collect", "assistants", "use", "share", "keep", "choices", "cookies", "contact"],
  refunds: ["before", "after", "wrong", "amount", "timing", "contact"],
  accessibility: ["goal", "how", "gaps", "contact"],
} as const;
export type LegalPageName = keyof typeof LEGAL_PAGES;
