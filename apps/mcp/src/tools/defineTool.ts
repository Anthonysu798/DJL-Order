// Every MCP tool is declared through defineTool, so each one meets specs/06 §5 conventions by construction:
// strict Zod input + output, all four annotation hints, an access rule, and a thin handler that returns data or a
// structured error with a fix_hint (specs/06 §6). Handlers call packages/core; no SQL here.
import type { ToolAccess } from "@maple/auth";
import type * as z from "zod/v4";
import type { Caller, RequestMeta } from "../auth/index.ts";
import type { McpServices } from "../services.ts";
import type { WidgetName } from "../widgets/index.ts";
import type { Locale } from "@maple/i18n/server";

export interface ToolAnnotationHints {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  readonly openWorldHint: boolean;
}

export interface ToolContext {
  readonly caller: Caller;
  readonly request: RequestMeta;
  readonly services: McpServices;
  /** ChatGPT's anonymized per-user id (`_meta["openai/subject"]`, "for rate limiting and identification"), hashed.
   *  A hint, never authority: used only to count guest limits per user behind the host's shared egress IPs. */
  readonly hostSubject?: string | null;
  /** The host's language hint for this call (`_meta["openai/locale"]`), or null. Read it through userLocale(). */
  readonly locale?: Locale | null;
}

export type ToolOutcome<T> =
  | { readonly ok: true; readonly data: T; readonly text: string; readonly meta?: Record<string, unknown> }
  | {
    readonly ok: false; readonly code: string; readonly message: string; readonly fixHint: string; readonly retryable: boolean;
    readonly details?: Record<string, unknown>;
  };

export interface ToolDefinition<I extends z.ZodObject = z.ZodObject, O extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly input: I;
  readonly output: O;
  readonly annotations: ToolAnnotationHints;
  readonly access: ToolAccess;
  /** MCP Apps resource that renders this tool's result (06 §8). */
  readonly widget?: WidgetName;
  /** ["app"]: only our own card may call it; hosts hide it from the model (MCP Apps `_meta.ui.visibility`). */
  readonly visibility?: readonly ("model" | "app")[];
  readonly handler: (input: z.output<I>, ctx: ToolContext) => Promise<ToolOutcome<z.output<O>>>;
}

const NAME = /^[a-z][a-z0-9_]{2,63}$/;

export function defineTool<I extends z.ZodObject, O extends z.ZodObject>(def: ToolDefinition<I, O>): ToolDefinition<I, O> {
  if (!NAME.test(def.name)) throw new Error(`tool name '${def.name}' must be snake_case, 3–64 chars`);
  if (def.title.length === 0 || def.title.length > 60) throw new Error(`${def.name}: title must be 1–60 chars`);
  if (def.description.length < 20 || def.description.length > 1_000) throw new Error(`${def.name}: description must be 20–1000 chars`);
  // Unknown keys must be rejected (AGENTS §5): build schemas with z.strictObject.
  const probe = def.input.safeParse({ __maple_unknown_key_probe: 1 });
  const rejectsUnknown = !probe.success && probe.error.issues.some((i) => i.code === "unrecognized_keys");
  if (!rejectsUnknown) throw new Error(`${def.name}: input schema must be z.strictObject (reject unknown keys)`);
  return def;
}
