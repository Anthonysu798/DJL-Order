# M4 plan — agent channel (MCP tools, widgets, linking)

Work packages: W1.4, W2.5, W3.1 (verification + linking; the hosted authorization server needs H5), W3.2, W3.3, W3.5 (channel kill switches).
Specs: 06 §3–§12, 14 (RT-030…), 09 §3.1 capabilities. User asked to proceed without check-ins (2026-12-21); this file stands in for the plan-mode review.

## Shape
- `apps/mcp` stays thin: tool file → Zod contract → `Caller` → `packages/core` use case → MCP result (06 §6). No SQL in the edge.
- Contracts for every tool's input/output live in `packages/contracts/src/mcp/` (strict objects, bounded strings, cents as integers).
- Core gains the use cases the channel needs and the web will reuse in M5: `resolveLinkedUser`, `getOrderStatus`, `listMyOrders`, `reorder`, `cancelOrder` (before acceptance → void through the outbox), `reportOrderIssue` (support case), `listSavedAddresses`, and `channelGate` (capabilities, fail closed).
- Identity: anonymous → read tools only; guest → `cart_token` (existing HMAC cart token, `cartActor`); linked → verified JWT, `sub` → `users.auth_subject` (created on first call). A guest cart presented with a linked token is claimed.
- Channel: linked → `agent_clients` row for the OAuth client; otherwise a User-Agent hint (ChatGPT / Claude) else `OTHER_MCP`. Kill switches `channel.<host>`, `mcp.guest_carts`, `mcp.write_tools` → `CHANNEL_PAUSED`; reads keep working.
- Rate limits (06 §10): in-process token buckets per IP / cart / token for now; Redis-backed buckets when Redis lands (logged).
- Widgets (06 §8): `restaurant-list`, `menu`, `cart`, `checkout-card`, `order-tracker` as `ui://maple/<name>.v1.html` resources, MIME `text/html;profile=mcp-app`. Written as type-checked TypeScript, types stripped at server start (`node:module` `stripTypeScriptTypes`), inlined into one HTML file each. MCP Apps bridge implemented directly (JSON-RPC over postMessage: `ui/initialize`, `ui/notifications/tool-result`, `tools/call`, `ui/open-link`, `ui/message`). No network calls, empty `connectDomains`. Strings from `packages/i18n`, injected per locale.

## Deltas from 06 (logged in DECISIONS-LOG)
- Stores are addressed by `store_slug` (search returns it with `store_id`); items and options by their stable keys (`item_key`, `group_key` + `option_key`), the same ids carts and the REST API already use.
- Widgets are vanilla TypeScript instead of React + Vite: no new dependencies, nothing to bundle, smaller HTML.
- `get_fulfillment_options` reports delivery unavailable until M6.
- OAuth: token verification, scopes, linking and claiming are built and tested with a local JWKS; the WorkOS tenant (H5) is a human item.

## Verify
- MCP contract tests through the in-process client: every tool's happy path, IDOR (another guest's cart / order → NOT_FOUND), scope refusals with `ACCOUNT_LINK_REQUIRED`, kill switch → `CHANNEL_PAUSED`, rate limit → `RATE_LIMITED`.
- Tool descriptor snapshot (names, annotations, schemas) reviewed intentionally.
- Agent journey over MCP: search → menu → item → cart → quote → checkout link; the link opens the same checkout page and total as the web (P1–P4, N2, N3 from 06 §12).
- Inspector CLI smoke lists 15 tools and 5 resources; `pnpm check`, `pnpm test:int`.
