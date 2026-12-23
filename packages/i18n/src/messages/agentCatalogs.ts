// The `agent` namespace alone, per locale: what the MCP widgets ship (see ../agent/index.ts).
import type { Locale } from "../locale/index.ts";
import type { CatalogShape } from "../translate/index.ts";
import { agent as enAgent } from "./en-CA/agent.ts";
import { agent as frAgent } from "./fr-CA/agent.ts";
import { agent as zhAgent } from "./zh-Hans/agent.ts";
import { agent as zhHantAgent } from "./zh-Hant/agent.ts";

export type AgentCatalog = { readonly agent: typeof enAgent };
export const AGENT_CATALOGS: Readonly<Record<Locale, CatalogShape<AgentCatalog>>> = {
  "en-CA": { agent: enAgent }, "fr-CA": { agent: frAgent }, "zh-Hans": { agent: zhAgent }, "zh-Hant": { agent: zhHantAgent },
};
