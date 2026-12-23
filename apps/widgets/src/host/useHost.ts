// Connects a widget to its host over the MCP Apps bridge (ext-apps App + our quiet transport) and exposes the latest
// tool result, the host's locale/theme and a HostBridge. Outside a host (file://) it stays on the skeleton.
import { App, applyHostFonts, applyHostStyleVariables, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { negotiateLocale, type Locale } from "@maple/i18n/agent";
import { useEffect, useState } from "react";
import { createAppBridge, createDetachedBridge, type HostBridge } from "./bridge.ts";
import { QuietPostMessageTransport } from "./quietTransport.ts";
import { failedOutcome, toOutcome, type ToolOutcome } from "./toolOutcome.ts";

export type HostPhase = "connecting" | "waiting" | "ready" | "failed" | "detached";
export type HostTheme = "light" | "dark";

export interface HostSnapshot {
  readonly phase: HostPhase;
  readonly result: ToolOutcome | null;
  readonly locale: Locale;
  readonly theme: HostTheme | null;
  readonly timeZone: string | undefined;
  readonly bridge: HostBridge;
}

function documentLocale(): string | undefined {
  // ChatGPT mirrors its locale to <html lang>; browsers give navigator.language.
  return document.documentElement.getAttribute("lang") ?? (typeof navigator === "undefined" ? undefined : navigator.language);
}

function fromContext(ctx: McpUiHostContext | undefined, prev: HostSnapshot): HostSnapshot {
  if (!ctx) return prev;
  // The card wears the chat's own colours, corners and font when the host sends them (theme/widget.css has the fallbacks).
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
  return {
    ...prev,
    locale: ctx.locale ? negotiateLocale(ctx.locale) : prev.locale,
    theme: ctx.theme ?? prev.theme,
    timeZone: ctx.timeZone ?? prev.timeZone,
  };
}

function initialSnapshot(): HostSnapshot {
  const embedded = typeof window !== "undefined" && window.parent !== window;
  return {
    phase: embedded ? "connecting" : "detached",
    result: null,
    locale: negotiateLocale(documentLocale()),
    theme: null,
    timeZone: undefined,
    bridge: createDetachedBridge(),
  };
}

export function useHost(widgetName: string): HostSnapshot {
  const [snapshot, setSnapshot] = useState<HostSnapshot>(initialSnapshot);

  useEffect(() => {
    if (window.parent === window) return undefined;
    const app = new App({ name: `maple-${widgetName}`, version: "1.0.0" }, {}, { autoResize: true, webMcpBridge: false });
    const bridge = createAppBridge(app);
    let live = true;
    const update = (fn: (prev: HostSnapshot) => HostSnapshot) => { if (live) setSnapshot(fn); };
    // Handlers are registered before connect so the first tool-result is not missed (ext-apps handler timing).
    app.ontoolresult = (params) => update((prev) => ({ ...prev, bridge, phase: "ready", result: toOutcome(params) }));
    app.ontoolcancelled = () => update((prev) => ({ ...prev, bridge, phase: "ready", result: failedOutcome("CANCELLED") }));
    app.onhostcontextchanged = (ctx) => update((prev) => fromContext(ctx, prev));
    app.connect(new QuietPostMessageTransport(window.parent))
      .then(() => update((prev) => {
        const next = fromContext(app.getHostContext(), { ...prev, bridge });
        return { ...next, phase: next.result ? "ready" : "waiting" };
      }))
      .catch(() => update((prev) => ({ ...prev, phase: "failed" })));
    return () => {
      live = false;
      void app.close();
    };
  }, [widgetName]);

  return snapshot;
}
