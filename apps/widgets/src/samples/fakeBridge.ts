// A recording HostBridge for tests and previews: canned tool outcomes, every call kept for assertions.
import type { HostBridge, SavedState, ToolOutcome, WidgetToolName } from "../host/index.ts";
import { failedOutcome } from "../host/index.ts";

type Reply = ToolOutcome | ((args: Readonly<Record<string, unknown>>) => ToolOutcome);

export interface FakeBridge extends HostBridge {
  readonly calls: { name: WidgetToolName; args: Readonly<Record<string, unknown>> }[];
  readonly messages: string[];
  readonly links: string[];
  readonly contexts: Readonly<Record<string, unknown>>[];
  readonly saved: SavedState[];
}

export function ok(data: unknown, meta: Readonly<Record<string, unknown>> = {}): ToolOutcome {
  return { ok: true, data, meta, error: null };
}

export function toolError(code: string, message: string): ToolOutcome {
  return { ok: false, data: null, meta: {}, error: { code, message } };
}

export function fakeBridge(replies: Partial<Record<WidgetToolName, Reply | Reply[]>> = {}, state: SavedState | null = null): FakeBridge {
  const queues = new Map<WidgetToolName, Reply[]>(
    Object.entries(replies).map(([k, v]) => [k as WidgetToolName, Array.isArray(v) ? [...v] : [v]]),
  );
  const bridge: FakeBridge = {
    calls: [], messages: [], links: [], contexts: [], saved: [],
    async callTool(name, args) {
      bridge.calls.push({ name, args });
      const queue = queues.get(name) ?? [];
      const reply = queue.length > 1 ? queue.shift() : queue[0];
      if (!reply) return failedOutcome("NO_REPLY");
      return typeof reply === "function" ? reply(args) : reply;
    },
    async sendMessage(text) { bridge.messages.push(text); return true; },
    async openLink(url) { bridge.links.push(url); return true; },
    async shareContext(data) { bridge.contexts.push(data); },
    saveState(s) { bridge.saved.push(s); },
    loadState: () => state,
  };
  return bridge;
}
