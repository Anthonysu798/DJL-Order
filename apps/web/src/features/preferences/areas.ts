// Which words a page's browser code gets. The whole catalog is about 25 KB compressed per language; customer pages need a
// third of it. The proxy names the area from the path, the root layout picks the messages. A link from a customer page to
// any other area must be a plain <a> (full load): client navigation keeps the root layout, and with it these messages.
/** Set only by proxy.ts; any client-sent copy is dropped there. */
export const AREA_HEADER = "x-maple-area";
export type Area = "customer" | "full";

const CUSTOMER_PATH = /^\/(?:$|(?:search|cart|s|g|c|o|d|help|legal|account|invite)(?:\/|$))/;
export const areaOf = (path: string): Area => (CUSTOMER_PATH.test(path) ? "customer" : "full");

/** Everything the customer features read in the browser (checked by customerMessages.test.ts). */
export const CUSTOMER_NAMESPACES = ["common", "shop", "group", "account", "cards", "auth", "checkout", "track", "orders", "waitlist", "menu.dietary", "menu.allergen", "settings.cuisineTag", "driver.page", "growth.join", "growth.invite", "growth.credits", "growth.phone", "growth.failed"] as const;
/** Legal text is rendered on the server only. */
export const SERVER_ONLY_NAMESPACES = ["legal", "agent", "notify"] as const;
