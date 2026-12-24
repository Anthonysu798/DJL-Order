// What a widget may ask of its host (06 §8): call one of our tools, post a user message, open a link, share the cart
// reference with the model, keep per-widget state. No network of our own (CSP connectDomains is empty).
import type { App } from "@modelcontextprotocol/ext-apps";
import { isOpenableUrl } from "./safeLink.ts";
import { failedOutcome, toOutcome, type ToolOutcome } from "./toolOutcome.ts";

export type WidgetToolName =
  | "create_cart" | "update_cart" | "get_cart" | "quote_order" | "create_checkout_link" | "pay_with_saved_method" | "get_order_status" | "cancel_order";

export interface SavedState {
  /** May be shown to the model by the host. */
  readonly visible: Readonly<Record<string, unknown>>;
  /** UI-only (ChatGPT privateContent); still never a place for PII. */
  readonly hidden: Readonly<Record<string, unknown>>;
}

export interface HostBridge {
  callTool(name: WidgetToolName, args: Readonly<Record<string, unknown>>): Promise<ToolOutcome>;
  /** Posts a follow-up user message (`ui/message`). Resolves false when the host refused or is absent. */
  sendMessage(text: string): Promise<boolean>;
  openLink(url: string): Promise<boolean>;
  /** `ui/update-model-context`: the latest call replaces the previous one. */
  shareContext(data: Readonly<Record<string, unknown>>): Promise<void>;
  saveState(state: SavedState): void;
  loadState(): SavedState | null;
}

interface OpenAiGlobals {
  readonly widgetState?: unknown;
  readonly setWidgetState?: (state: unknown) => void;
}

function openAiGlobals(): OpenAiGlobals | undefined {
  return (window as Window & { openai?: OpenAiGlobals }).openai;
}

function asRecord(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// Widget state is a host extra (ChatGPT `window.openai.setWidgetState`), feature-detected; the MCP Apps spec has none.
function saveWidgetState(state: SavedState): void {
  openAiGlobals()?.setWidgetState?.({ modelContent: state.visible, privateContent: state.hidden });
}

function loadWidgetState(): SavedState | null {
  const raw = asRecord(openAiGlobals()?.widgetState);
  if (!("modelContent" in raw) && !("privateContent" in raw)) return null;
  return { visible: asRecord(raw.modelContent), hidden: asRecord(raw.privateContent) };
}

/** The host said it does not take tool calls, so the call never left. Any other failure leaves open what happened. */
export function hostCannotCall(error: unknown): boolean {
  const { code } = asRecord(error);
  return code === -32601 || code === "CAPABILITY_NOT_SUPPORTED"; // JSON-RPC "method not found", or the SDK's own check
}

export function createAppBridge(app: App): HostBridge {
  return {
    async callTool(name, args) {
      try {
        return toOutcome(await app.callServerTool({ name, arguments: { ...args } }));
      } catch (error) {
        return failedOutcome(hostCannotCall(error) ? "HOST_CANNOT_CALL" : "HOST_CALL_FAILED");
      }
    },
    async sendMessage(text) {
      try {
        const res = await app.sendMessage({ role: "user", content: [{ type: "text", text }] });
        return res.isError !== true;
      } catch {
        return false;
      }
    },
    async openLink(url) {
      if (!isOpenableUrl(url)) return false;
      try {
        const res = await app.openLink({ url });
        return res.isError !== true;
      } catch {
        return false;
      }
    },
    async shareContext(data) {
      try {
        await app.updateModelContext({ structuredContent: { ...data } });
      } catch {
        // Optional host feature; the cart still works, the agent can ask for it with get_cart.
      }
    },
    saveState: saveWidgetState,
    loadState: loadWidgetState,
  };
}

/** Bridge for a page opened outside a host (file://, previews): every action fails softly, nothing is sent anywhere. */
export function createDetachedBridge(): HostBridge {
  return {
    callTool: async () => failedOutcome("NO_HOST"),
    sendMessage: async () => false,
    openLink: async () => false,
    shareContext: async () => undefined,
    saveState: () => undefined,
    loadState: () => null,
  };
}
