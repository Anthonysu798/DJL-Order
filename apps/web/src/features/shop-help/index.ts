// Public surface of the shop-help feature: the help centre (a browser component) and the legal pages (server components).
export { companyDetails, privacyEmail, supportEmail } from "./contact.ts";
export { HelpPage, type HelpPageProps } from "./HelpPage.tsx";
export { HelpSkeleton } from "./HelpSkeleton.tsx";
export { isLegalPage, LEGAL_PAGES, LegalPage } from "./LegalPage.tsx";
