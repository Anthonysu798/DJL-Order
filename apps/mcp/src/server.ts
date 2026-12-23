// One McpServer per request (stateless, specs/06 §3). Only fixed text, registered tools and widget resources.
import { McpServer } from "@modelcontextprotocol/server";
import type { Caller, RequestMeta } from "./auth/index.ts";
import { SERVER_INSTRUCTIONS } from "./instructions.ts";
import type { McpServices } from "./services.ts";
import { registerTools, TOOLS, type ToolDefinition } from "./tools/index.ts";
import { registerWidgets } from "./widgets/index.ts";

export interface ServerInput {
  readonly version: string;
  readonly caller: Caller;
  readonly request: RequestMeta;
  readonly services: McpServices;
  /** `_meta.ui.domain` for this host and URL (http/endpoints.ts). */
  readonly widgetDomain?: string | undefined;
  readonly tools?: readonly ToolDefinition[] | undefined;
}

export function createServer(input: ServerInput): McpServer {
  const server = new McpServer(
    { name: "djl-order", title: "DJL Order", version: input.version },
    { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {}, ...(input.services.widgets.size > 0 ? { resources: {} } : {}) } },
  );
  registerTools(server, input.tools ?? TOOLS, { caller: input.caller, request: input.request, services: input.services });
  registerWidgets(server, input.services.widgets, input.widgetDomain);
  return server;
}
