// structuredContent shapes the widgets render, typed from the MCP contracts (packages/contracts/src/mcp). Type-only:
// the schemas stay on the server so each widget bundle carries no contract code.
import type { z } from "zod";
import type {
  CancelOrderOutput, CreateCheckoutLinkOutput, GetMenuOutput, McpCart, OrderStatusOutput, PayWithSavedMethodOutput, PublicMenuResponse,
  QuoteOrderOutput, ReorderChange, SavedPayOffer as SavedPayOfferSchema, SearchRestaurantsOutput,
} from "@maple/contracts";

export type SearchResult = z.infer<typeof SearchRestaurantsOutput>;
export type RestaurantCardData = SearchResult["results"][number];
export type CompactMenu = z.infer<typeof GetMenuOutput>;
export type FullMenu = z.infer<typeof PublicMenuResponse>;
export type FullMenuItem = FullMenu["categories"][number]["items"][number];
export type FullMenuGroup = FullMenu["groups"][number];
export type Cart = z.infer<typeof McpCart>;
export type CartLine = Cart["lines"][number];
export type CartChange = z.infer<typeof ReorderChange>;
export type Quote = z.infer<typeof QuoteOrderOutput>;
export type CheckoutLink = z.infer<typeof CreateCheckoutLinkOutput>;
export type OrderStatus = z.infer<typeof OrderStatusOutput>;
/** `_meta["maple/saved_pay"]` of quote_order. Holds the one-time code: read it, send it back, show it nowhere. */
export type SavedPayOffer = z.infer<typeof SavedPayOfferSchema>;
export type PayAnswer = z.infer<typeof PayWithSavedMethodOutput>;
export type CancelResult = z.infer<typeof CancelOrderOutput>;

/** `_meta["maple/order_ref"]`: what get_order_status / cancel_order need to find the order again. */
export interface OrderRef {
  readonly order_id?: string;
  readonly cart_id?: string;
  readonly cart_token?: string;
}

/** A cart reference the widgets pass back to cart tools (cart_token for guests only). */
export interface CartRef {
  readonly cart_id: string;
  readonly cart_token?: string;
}
