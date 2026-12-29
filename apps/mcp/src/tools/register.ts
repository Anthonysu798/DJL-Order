// Registers tool definitions on a per-request McpServer and enforces, in order: scope access, the channel kill switches
// (writes only, 06 §10), then the handler. Any thrown error becomes a structured tool error with a fix_hint.
import { requireScopes, type McpServer } from "@modelcontextprotocol/server";
import { assertChannelOpen } from "@maple/core";
import type { ToolAccess } from "@maple/auth";
import type { Caller } from "../auth/index.ts";
import { widgetUri } from "../widgets/index.ts";
import type { ToolContext, ToolDefinition, ToolOutcome } from "./defineTool.ts";
import { hostSubjectOf } from "../limits/index.ts";
import { toFailure } from "./errors.ts";
import { hostInput } from "./hostInput.ts";
import { hostOutput } from "./hostOutput.ts";
import { hostLocaleOf } from "./userLocale.ts";

type Refusal = Extract<ToolOutcome<never>, { ok: false }>;

function refuse(access: ToolAccess, caller: Caller): Refusal | null {
  if (access === "public" || access === "guest_or:orders:write") return null; // guest tokens are checked in core
  if (caller.kind === "linked" && caller.scopes.includes(access)) return null;
  return {
    ok: false, code: "ACCOUNT_LINK_REQUIRED", retryable: false,
    message: "This needs a connected DJL Order account.",
    fixHint: `Ask the user to connect their DJL Order account (scope ${access}), then call this tool again.`,
  };
}

function toResult(outcome: ToolOutcome<unknown>, uri: string | null) {
  if (outcome.ok) {
    const meta = { ...(outcome.meta ?? {}), ...(uri ? { ui: { resourceUri: uri } } : {}) };
    return {
      content: [{ type: "text" as const, text: outcome.text }],
      structuredContent: outcome.data as Record<string, unknown>,
      ...(Object.keys(meta).length > 0 ? { _meta: meta } : {}),
    };
  }
  const error = {
    code: outcome.code, message: outcome.message, retryable: outcome.retryable, fix_hint: outcome.fixHint,
    ...(outcome.details ? { details: outcome.details } : {}),
  };
  return { isError: true, content: [{ type: "text" as const, text: `${outcome.message} ${outcome.fixHint}` }], structuredContent: { error } };
}

/** Mirrors actors.ts: without orders:write, or when a cart token is presented, the call acts as a guest (review M3). */
function actsAsGuest(caller: Caller, input: Record<string, unknown>): boolean {
  if (typeof input["cart_token"] === "string") return true;
  return !(caller.kind === "linked" && caller.scopes.includes("orders:write"));
}

/** `_meta` of this tools/call as the SDK hands it to the handler (ctx.mcpReq._meta). */
type CallContext = { readonly mcpReq?: { readonly _meta?: Record<string, unknown> } } | undefined;

function withCallMeta(ctx: ToolContext, call: CallContext): ToolContext {
  const meta = call?.mcpReq?._meta;
  return { ...ctx, hostSubject: hostSubjectOf(meta?.["openai/subject"]), locale: hostLocaleOf(meta) };
}

async function run(tool: ToolDefinition, args: unknown, ctx: ToolContext): Promise<ToolOutcome<unknown>> {
  const refusal = refuse(tool.access, ctx.caller);
  if (refusal) return refusal;
  try {
    const input = tool.input.parse(args ?? {});
    if (!tool.annotations.readOnlyHint) {
      await assertChannelOpen(ctx.services.commerce, { channel: ctx.request.channel, write: true, guest: actsAsGuest(ctx.caller, input) });
    }
    return await tool.handler(input, ctx);
  } catch (error) {
    const failure = toFailure(error);
    if (failure.code === "INTERNAL" || failure.code === "RETRYABLE") ctx.services.onToolError?.(tool.name, error);
    return failure;
  }
}

function descriptorMeta(tool: ToolDefinition, uri: string | null) {
  const ui = { ...(uri ? { resourceUri: uri } : {}), ...(tool.visibility ? { visibility: [...tool.visibility] } : {}) };
  return Object.keys(ui).length > 0 ? { _meta: { ui, ...(uri ? { "openai/outputTemplate": uri } : {}) } } : {};
}

export function registerTools(server: McpServer, tools: readonly ToolDefinition[], ctx: ToolContext): void {
  for (const tool of tools) {
    const scoped = tool.access !== "public" && tool.access !== "guest_or:orders:write";
    const uri = tool.widget && ctx.services.widgets.has(tool.widget) ? widgetUri(tool.widget) : null;
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: hostInput(tool.input), // checked strictly in run()
        outputSchema: hostOutput(tool.output),
        annotations: { title: tool.title, ...tool.annotations },
        // MCP Apps (ext-apps spec) + the OpenAI compatibility alias for the same template.
        ...descriptorMeta(tool, uri),
        ...(scoped ? { scopeChallenge: requireScopes(tool.access) } : {}),
      },
      async (args: unknown, call: CallContext) => toResult(await run(tool, args, withCallMeta(ctx, call)), uri),
    );
  }
}
