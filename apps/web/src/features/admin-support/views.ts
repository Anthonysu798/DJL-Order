// Shared by the server page (reads ?view= and ?category=) and the client list, so it lives outside the client component.
import type { SupportCategory, SupportQuery } from "@maple/contracts";

export type SupportView = SupportQuery["view"];
export const SUPPORT_VIEWS = ["ACTIVE", "LIVE_ORDERS", "WAITING_MERCHANT", "WAITING_CUSTOMER", "DONE"] as const satisfies readonly SupportView[];
export const SUPPORT_CATEGORIES = ["ALLERGY", "SAFETY", "MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "PAYMENT", "ACCOUNT", "OTHER"] as const satisfies readonly SupportCategory[];
