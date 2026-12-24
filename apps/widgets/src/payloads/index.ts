// Public surface of the payloads module: tool-result types and the checks that guard rendering.
export {
  isCancelResult, isCart, isCheckoutLink, isCompactMenu, isFullMenu, isOrderStatus, isPayAnswer, isQuote, isSearchResult, readCartRef,
  readChanges, readOrderRef, readSavedPayOffer,
} from "./guards.ts";
export type {
  CancelResult, Cart, CartChange, CartLine, CartRef, CheckoutLink, CompactMenu, FullMenu, FullMenuGroup, FullMenuItem, OrderRef,
  OrderStatus, PayAnswer, Quote, RestaurantCardData, SavedPayOffer, SearchResult,
} from "./types.ts";
