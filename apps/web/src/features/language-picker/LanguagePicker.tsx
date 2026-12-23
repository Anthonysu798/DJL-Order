// Language picker for every surface (07 §8). Native <select>: keyboard, screen readers and phones handle it well, 44 px tall.
// Each language is written in itself with its own `lang`. Saving sets the cookie (server action) and, when signed in, the
// account; a /fr, /zh… URL prefix would override the cookie, so the prefix is dropped from the address first.
"use client";
import { isLocale, LOCALE_NAMES, LOCALES, localeFromPrefix, useLocale, useT, type Locale } from "@maple/i18n";
import { usePathname, useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { apiCall } from "../api/index.ts";
import { setLocale } from "../preference-actions/index.ts";

/** Path without a leading locale prefix (`/zh/c/1` → `/c/1`); other paths unchanged. */
export function withoutLocalePrefix(pathname: string): string {
  const [, first, ...rest] = pathname.split("/");
  return localeFromPrefix(first) ? `/${rest.join("/").replace(/^\/+/, "")}` : pathname;
}

export function LanguagePicker({ signedIn = false, className = "" }: { readonly signedIn?: boolean; readonly className?: string }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  const [pending, start] = useTransition();
  const [announce, setAnnounce] = useState("");

  const choose = (value: string) => {
    if (!isLocale(value) || value === locale) return;
    const next: Locale = value;
    start(async () => {
      await setLocale(next);
      if (signedIn) await apiCall("PUT", "/v1/auth/locale", { locale: next }).catch(() => undefined); // cookie already applies
      const plain = withoutLocalePrefix(pathname);
      if (plain !== pathname) router.replace(`${plain}${window.location.search}`);
      router.refresh();
      setAnnounce(t("common.languageChanged", { language: LOCALE_NAMES[next] }));
    });
  };

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <label htmlFor={id} className="sr-only">{t("common.language")}</label>
      <select id={id} value={locale} disabled={pending} aria-busy={pending || undefined} onChange={(e) => choose(e.target.value)}
        className="min-h-11 rounded-sm bg-transparent px-2 text-sm text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60">
        {LOCALES.map((l) => <option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>)}
      </select>
      <span role="status" aria-live="polite" className="sr-only">{announce}</span>
    </div>
  );
}
