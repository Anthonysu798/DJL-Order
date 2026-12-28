// Public surface of the messages module (server side: imports every catalog).
export { CATALOGS, type Catalog } from "./catalogs.ts";
export { getTranslator, messagesFor, messagesForNamespaces } from "./getTranslator.ts";
export type { MessageKey } from "./keys.ts";
export { AGENT_CATALOGS, type AgentCatalog } from "./agentCatalogs.ts";
export { TERMS_VERSION, termsText, type ShownTerms } from "./termsVersion.ts";
export { LEGAL_PAGES, type LegalPageName } from "./legalSections.ts";
