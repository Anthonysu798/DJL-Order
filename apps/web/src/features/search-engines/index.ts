// Public surface of the search-engines feature: what crawlers and assistants are told about our pages.
export { baseOf, languageAlternates, localizedPath, within } from "./alternates.ts";
export { robotsText, sitemapXml } from "./crawling.ts";
export { JsonLd } from "./JsonLd.tsx";
export { llmsText } from "./llms.ts";
export { absolute, homeFacts, organization } from "./organization.ts";
export { publicOrigin } from "./origin.ts";
export { pageAddresses } from "./pageAddresses.ts";
