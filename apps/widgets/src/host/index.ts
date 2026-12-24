// Public surface of the host module: the MCP Apps bridge as the widgets use it.
export { createAppBridge, createDetachedBridge, hostCannotCall, type HostBridge, type SavedState, type WidgetToolName } from "./bridge.ts";
export { newIdempotencyKey } from "./idempotency.ts";
export { isOpenableUrl } from "./safeLink.ts";
export { errorText } from "./errorText.ts";
export { failedOutcome, metaValue, toOutcome, type ToolOutcome, type WidgetError } from "./toolOutcome.ts";
export { useHost, type HostPhase, type HostSnapshot, type HostTheme } from "./useHost.ts";
