// postMessage transport to the host frame (MCP Apps, SEP-1865). Same contract as ext-apps' PostMessageTransport, minus
// its console.debug of every message: tool results carry cart tokens and order details (AGENTS §5, nothing in logs).
import type { JSONRPCMessage, Transport } from "@modelcontextprotocol/client";

function isJsonRpc(data: unknown): data is JSONRPCMessage {
  return typeof data === "object" && data !== null && (data as { jsonrpc?: unknown }).jsonrpc === "2.0";
}

export class QuietPostMessageTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;
  readonly #target: Window;
  readonly #listener = (event: MessageEvent): void => {
    // Only the host frame we talk to may speak; anything else (other frames, extensions) is ignored.
    if (event.source !== this.#target || !isJsonRpc(event.data)) return;
    this.onmessage?.(event.data);
  };

  constructor(target: Window) {
    this.#target = target;
  }

  async start(): Promise<void> {
    window.addEventListener("message", this.#listener);
  }

  async send(message: JSONRPCMessage): Promise<void> {
    // The sandboxed host origin is not known to the view; the spec uses "*" and the host checks the source frame.
    this.#target.postMessage(message, "*"); // nosemgrep: javascript.browser.security.wildcard-postmessage-configuration.wildcard-postmessage-configuration
  }

  async close(): Promise<void> {
    window.removeEventListener("message", this.#listener);
    this.onclose?.();
  }
}
