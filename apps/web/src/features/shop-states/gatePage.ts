// Where the gate sends people and what it calls the page they were opening. `next` comes from our own pages, but it ends
// up in a link, so it is checked again here: a path on this site or nothing.
import type { MessageKey } from "@maple/i18n";
import { CreditCardIcon, Invoice01Icon, Location01Icon, ShoppingBag01Icon, Ticket01Icon, UserGroupIcon, UserIcon, type IconGlyph } from "@maple/ui";

/** The customers' sign-in page (`/sign-in` is the one for restaurants and staff). */
export const SIGN_IN_PATH = "/account/sign-in";
const AFTER_SIGN_IN = "/account";
const MAX_PATH = 512;

/** `next` when it is a path on this site, else the account page. Never another site, never the sign-in page itself. */
export function sameSitePath(next: string): string {
  const safe = next.length <= MAX_PATH && /^\/(?![/\\])[^\\\s\p{Cc}]*$/u.test(next);
  if (!safe) return AFTER_SIGN_IN;
  const path = next.split(/[?#]/, 1)[0] ?? "";
  return path === SIGN_IN_PATH || path.startsWith(`${SIGN_IN_PATH}/`) ? AFTER_SIGN_IN : next;
}

export const signInHref = (next: string): string => `${SIGN_IN_PATH}?next=${encodeURIComponent(sameSitePath(next))}`;

export interface GatePage { readonly label: MessageKey; readonly icon: IconGlyph }

// The first root that holds the path wins, so the longer roots come first.
const PAGES: readonly (readonly [root: string, page: GatePage])[] = [
  ["/account/orders", { label: "gate.page.orders", icon: Invoice01Icon }],
  ["/account/addresses", { label: "gate.page.addresses", icon: Location01Icon }],
  ["/account/credits", { label: "gate.page.credits", icon: Ticket01Icon }],
  ["/account/invite", { label: "gate.page.invite", icon: UserGroupIcon }],
  ["/account/payment-methods", { label: "gate.page.cards", icon: CreditCardIcon }],
  ["/account", { label: "gate.page.account", icon: UserIcon }],
  ["/c", { label: "gate.page.checkout", icon: ShoppingBag01Icon }],
  ["/o", { label: "gate.page.order", icon: Invoice01Icon }],
];

/** What the page behind the gate is, when its address says so. Nothing for a page we cannot name. */
export function pageBehind(next: string): GatePage | null {
  const path = (sameSitePath(next).split(/[?#]/, 1)[0] ?? "").replace(/\/+$/, "");
  return PAGES.find(([root]) => path === root || path.startsWith(`${root}/`))?.[1] ?? null;
}
