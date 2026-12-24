// The month a credit is paid from: a calendar month in Toronto, as the owner reads a calendar (M11 §4.5).
import { localParts } from "../hours/index.ts";

export const BUDGET_ZONE = "America/Toronto";
/** YYYY-MM-01 */
export const budgetMonth = (at: Date): string => `${localParts(at, BUDGET_ZONE).date.slice(0, 7)}-01`;
