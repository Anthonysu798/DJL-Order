# Claude connector directory — listing draft (claude.ai/directory/manage → Submit new → MCP connector)

- **Server URL:** `https://mcp.maple.example/claude/mcp` (see hosts/README.md item 1 for why a separate path)
- **Name (≤ 100):** DJL Order
- **One-liner (≤ 200):** Order food for pickup from independent Canadian restaurants, with the full price before you pay.
- **Description (≤ 2,000):** Search restaurants near a postal code, browse menus, choose options and build a cart. DJL Order
  quotes the all-in total (items, tax, fees) from the server; the agent never computes prices. Checkout happens on
  DJL Order's secure page via a one-time link: nothing is charged in the chat, and the card is charged only once the
  restaurant accepts. Track orders and cancel before the restaurant accepts.
- **Categories:** TODO(product) — e.g. Food & drink, Shopping
- **Docs URL:** https://maple.example/help · **Privacy:** https://maple.example/legal/privacy · **Support:** support@djl-order.example
- **Use cases:** find a restaurant; order for pickup; check an order. Before connecting: nothing (guest carts work);
  sign-in links past orders and saved details. Reads and writes (cart, checkout link, cancel before acceptance).
- **Data handling:** first-party API; no health data; no sponsored content; no profiling from conversation content.
- **Tools:** 15, all with `title` and explicit read-only/destructive/open-world/idempotent hints (enforced in
  `apps/mcp/src/tools/defineTool.ts`); only `cancel_order` is destructive.
- **Allowed link origins (ui/open-link):** `https://maple.example` (checkout and tracking pages).
- **Screenshots (3–5 PNG, ≥ 1000 px, response only):** restaurant list · menu item options · cart with quote ·
  checkout card · order tracker. Capture from a custom-connector session on staging.
- **Compliance:** human confirmation for every payment happens on our page (no autonomous transactions); no money
  transfer or crypto; no AI media generation.
- **Test & launch:** run `npx @modelcontextprotocol/inspector --cli <url> --transport http --method tools/list` and
  every tool once on staging; keep token responses < 10 s.
