// Where the frame's links go and which one is lit. Kept apart from the components so it can be tested without a page.
import type { MessageKey } from "@maple/i18n";
import { AiChat02Icon, HelpCircleIcon, Home01Icon, Invoice01Icon, Location01Icon, Search01Icon, Ticket01Icon, UserGroupIcon, UserIcon, type IconGlyph } from "@maple/ui";
import { withoutLocalePrefix } from "../language-picker/index.ts";

export type NavKey = "home" | "orders" | "group" | "credits" | "addresses" | "chat" | "help";
/** What the address says the person is looking at; `account` and `search` have no link in the rail. */
export type SitePart = NavKey | "account" | "search" | null;

export interface NavItem { readonly key: NavKey; readonly href: string; readonly label: MessageKey; readonly icon: IconGlyph }
export interface NavGroup { readonly label: MessageKey; readonly items: readonly NavItem[] }

/** A group order starts from a cart (the organizer's panel is on the cart page). */
const GROUP_START = "/cart";

export const RAIL: readonly NavGroup[] = [
  { label: "frame.nav.order", items: [
    { key: "home", href: "/", label: "frame.nav.home", icon: Home01Icon },
    { key: "orders", href: "/account/orders", label: "frame.nav.orders", icon: Invoice01Icon },
    { key: "group", href: GROUP_START, label: "frame.nav.group", icon: UserGroupIcon },
  ] },
  { label: "frame.nav.account", items: [
    { key: "credits", href: "/account/credits", label: "frame.nav.credits", icon: Ticket01Icon },
    { key: "addresses", href: "/account/addresses", label: "frame.nav.addresses", icon: Location01Icon },
  ] },
  { label: "frame.nav.more", items: [
    { key: "chat", href: "/chat", label: "frame.nav.chat", icon: AiChat02Icon },
    { key: "help", href: "/help", label: "shop.shell.help", icon: HelpCircleIcon },
  ] },
];

export type TabKey = "home" | "search" | "orders" | "account";
export const TABS: readonly { readonly key: TabKey; readonly href: string; readonly label: MessageKey; readonly icon: IconGlyph }[] = [
  { key: "home", href: "/", label: "frame.nav.home", icon: Home01Icon },
  { key: "search", href: "/search", label: "frame.nav.search", icon: Search01Icon },
  { key: "orders", href: "/account/orders", label: "frame.nav.orders", icon: Invoice01Icon },
  { key: "account", href: "/account", label: "frame.nav.account", icon: UserIcon },
];

/** The path as our routes know it: no language prefix, no trailing slash. */
const plain = (pathname: string): string => withoutLocalePrefix(pathname).replace(/\/+$/, "") || "/";
const under = (path: string, root: string): boolean => path === root || path.startsWith(`${root}/`);

/** Which part of the site an address belongs to. A restaurant's page and the cart light nothing, as in the design. */
export function partOf(pathname: string): SitePart {
  const p = plain(pathname);
  if (p === "/") return "home";
  if (under(p, "/account/orders") || under(p, "/o")) return "orders";
  if (under(p, "/account/credits") || under(p, "/account/invite") || under(p, "/invite")) return "credits";
  if (under(p, "/account/addresses")) return "addresses";
  if (under(p, "/account")) return "account";
  if (under(p, "/g")) return "group";
  if (under(p, "/chat")) return "chat";
  if (under(p, "/help")) return "help";
  if (under(p, "/search")) return "search";
  return null;
}

/** On a phone, everything about the account sits under the Account tab. */
export function tabOf(part: SitePart): TabKey | null {
  if (part === "home" || part === "search" || part === "orders") return part;
  return part === "account" || part === "credits" || part === "addresses" ? "account" : null;
}

/** A restaurant's page has its own bar at the bottom of a phone (the cart), so the tabs stay away. */
export const tabsShown = (pathname: string): boolean => !under(plain(pathname), "/s");
/** Account pages keep only the name, the cart and the account in the phone's top bar. */
export const slimBar = (pathname: string): boolean => under(plain(pathname), "/account");
export const isSearchPage = (pathname: string): boolean => plain(pathname) === "/search";

/** Two letters for the round badge: from the name, else from the (masked) email, else nothing (an icon is shown). */
export function initialsOf(name: string | null, email: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = (word: string | undefined) => [...(word ?? "")][0] ?? "";
  const letters = words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0]);
  const fromEmail = /^\p{L}/u.test(email ?? "") ? first(email ?? "") : "";
  return (letters || fromEmail).toLocaleUpperCase();
}

export const searchHref = (words: string): string => (words ? `/search?q=${encodeURIComponent(words)}` : "/search");
/** New words on the search page: the price, diet, mode and sort the person set there stay. */
export function sameFilters(current: URLSearchParams | { toString(): string }, words: string): string {
  const next = new URLSearchParams(current.toString());
  if (words) next.set("q", words); else next.delete("q");
  const query = next.toString();
  return query ? `/search?${query}` : "/search";
}
