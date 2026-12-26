// Public surface of the shop-shell feature: the frame around customer pages, and what the customer chose in it.
// Safe to import from browser code (nothing here reads next/headers); its look is shell.css, loaded by app/globals.css.
export { CartBar } from "./CartBar.tsx";
export { CustomerShell, type CustomerShellProps } from "./CustomerShell.tsx";
export { modeFromSearch, refreshShopPlace, takeModeMove, useShopMode, useShopPlace, withMode, type ShopMode, type ShopModeChoice, type ShopPlaceChoice } from "./shopChoice.ts";
export { useCustomer, type CustomerState, type ShopCustomer } from "./shopCustomer.tsx";
