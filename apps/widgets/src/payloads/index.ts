// Public surface of the payloads module: tool-result types and the checks that guard rendering.
export {
  isCancelResult, isCart, isCheckoutLink, isCompactMenu, isFullMenu, isOrderStatus, isQuote, isSearchResult, readCartRef, readChanges,
  readOrderRef,
} from "./guards.ts";
export type {
  CancelResult, Cart, CartChange, CartLine, CartRef, CheckoutLink, CompactMenu, FullMenu, FullMenuGroup, FullMenuItem, OrderRef,
  OrderStatus, Quote, RestaurantCardData, SearchResult,
} from "./types.ts";
