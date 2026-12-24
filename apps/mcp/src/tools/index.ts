// The tool registry (specs/06 §5): one file per tool, listed here. pay_with_saved_method is for our own card, not the model (06 §5.9b).
import { cancelOrder } from "./cancelOrder.ts";
import { createCart } from "./createCart.ts";
import { createCheckoutLink } from "./createCheckoutLink.ts";
import type { ToolDefinition } from "./defineTool.ts";
import { getFulfillmentOptions } from "./getFulfillmentOptions.ts";
import { getMenuItem } from "./getMenuItem.ts";
import { getOrderStatus } from "./getOrderStatus.ts";
import { getRestaurantMenu } from "./getRestaurantMenu.ts";
import { listMyOrders } from "./listMyOrders.ts";
import { listSavedAddresses } from "./listSavedAddresses.ts";
import { payWithSavedMethod } from "./payWithSavedMethod.ts";
import { quoteOrder } from "./quoteOrder.ts";
import { reorder } from "./reorder.ts";
import { reportOrderIssue } from "./reportOrderIssue.ts";
import { startGroupOrder } from "./startGroupOrder.ts";
import { searchRestaurants } from "./searchRestaurants.ts";
import { getCart, updateCart } from "./updateCart.ts";

export const TOOLS: readonly ToolDefinition[] = [
  searchRestaurants, getRestaurantMenu, getMenuItem,
  createCart, updateCart, getCart, startGroupOrder, getFulfillmentOptions, quoteOrder, createCheckoutLink, payWithSavedMethod,
  getOrderStatus, listMyOrders, reorder, cancelOrder, reportOrderIssue, listSavedAddresses,
] as unknown as readonly ToolDefinition[];

export { defineTool, type ToolContext, type ToolDefinition, type ToolOutcome } from "./defineTool.ts";
export { registerTools } from "./register.ts";
