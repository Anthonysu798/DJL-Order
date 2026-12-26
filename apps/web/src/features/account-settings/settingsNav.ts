// The six pages of the account settings and where each lives. Every one is a page of its own, so the menu is links.
import type { MessageKey } from "@maple/i18n";
import { CreditCardIcon, LanguageCircleIcon, Location01Icon, Notification01Icon, SquareLock02Icon, UserIcon, type IconGlyph } from "@maple/ui";

export type SettingsTab = "profile" | "addresses" | "payment" | "language" | "security" | "notifications";

export interface SettingsLink { readonly key: SettingsTab; readonly href: string; readonly label: MessageKey; readonly icon: IconGlyph }

export const SETTINGS_TABS: readonly SettingsLink[] = [
  { key: "profile", href: "/account", label: "profile.frame.tab.profile", icon: UserIcon },
  { key: "addresses", href: "/account/addresses", label: "profile.frame.tab.addresses", icon: Location01Icon },
  { key: "payment", href: "/account/payment-methods", label: "profile.frame.tab.payment", icon: CreditCardIcon },
  { key: "language", href: "/account/language", label: "profile.frame.tab.language", icon: LanguageCircleIcon },
  { key: "security", href: "/account/security", label: "profile.frame.tab.security", icon: SquareLock02Icon },
  { key: "notifications", href: "/account/notifications", label: "profile.frame.tab.notifications", icon: Notification01Icon },
];

/** Letters for the round badge beside the title: from the name, else from the (masked) email, else none (an icon is shown).
 * The same rule as the frame's account button, so both badges always agree. */
export function initialsOf(name: string | null, email: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = (word: string | undefined) => [...(word ?? "")][0] ?? "";
  const letters = words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0]);
  const fromEmail = /^\p{L}/u.test(email ?? "") ? first(email ?? "") : "";
  return (letters || fromEmail).toLocaleUpperCase();
}

/** "Name · email" under the title, with whatever of the two the account has. */
export const whoLine = (name: string | null, email: string | null): string => [name?.trim(), email?.trim()].filter(Boolean).join(" · ");
