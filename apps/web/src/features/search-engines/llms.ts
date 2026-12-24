// /llms.txt: what DJL Order is, in plain text, for assistants that look for it. Search engines do not use it. Keep it to what the
// restaurants page says and what is true today; change UPDATED with the words.
import { absolute } from "./organization.ts";

const UPDATED = "2026-12-24";

export function llmsText(origin: URL | undefined): string {
  const at = absolute(origin);
  return `# DJL Order

> DJL Order is an online ordering service for restaurants, opening first in Toronto, Canada. Customers order through AI assistants such as ChatGPT and Claude, or on the web. Restaurants pay no commission. DJL Order earns a flat $1 fee per order, normally paid by the customer.

Last updated: ${UPDATED}

Status: not launched yet. DJL Order is not listed in the ChatGPT or Claude directories yet.

## What it costs

- Restaurants pay no commission. They pay only Stripe's card processing, about 2.9% + 30¢ of what the customer pays.
- The customer pays the restaurant's own menu price plus a flat $1 fee, tax, and delivery when they choose it. A restaurant can choose to cover the $1.
- On a $40 pickup order in Ontario a restaurant keeps about $38. At a 25% marketplace commission it would keep $30.
- For comparison, delivery marketplaces in Canada list most delivery plans at 20% to 30% of each order, and less for pickup (Uber Eats: merchants.ubereats.com/ca/en/pricing, DoorDash: merchants.doordash.com/en-ca/pricing, checked December 2026).
- Prices on DJL Order must match the restaurant's in-store prices.

## How it works for a restaurant

- Orders ring on any tablet or computer in a browser, beside the POS the restaurant already has. No new hardware.
- The customer's card is charged when the restaurant accepts. Money goes to the restaurant's own Stripe account; DJL Order never holds it.
- Three ways to hand over food: pickup, the restaurant's own drivers, or, where available, a courier DJL Order books and the customer pays for.
- Pickup orders and the restaurant's own deliveries are checked with a four-digit code.
- The restaurant's dashboard is in English, French, and Simplified and Traditional Chinese.

## Assistants

DJL Order speaks the Model Context Protocol (MCP). Full test orders, with test payments, were placed through Claude in December 2026. ChatGPT, Codex, Gemini CLI, Cursor, VS Code, Copilot Studio and Le Chat support MCP too. The Gemini app is not connected yet. None of these companies endorses DJL Order.

## Pages

- [For restaurants](${at("/restaurants")}): what it costs, how orders arrive, what to have ready, and common questions
- [Order food](${at("/")}): find restaurants and order on the web
- [Help](${at("/help")}): orders, refunds and contact
- [Terms](${at("/legal/terms")}), [Privacy](${at("/legal/privacy")}), [Refunds](${at("/legal/refunds")})

Other languages: [French](${at("/fr/restaurants")}), [Simplified Chinese](${at("/zh/restaurants")}), [Traditional Chinese](${at("/zh-hant/restaurants")}).

The restaurants, people, dishes and prices in the page's demo are made-up samples.
`;
}
