// Language and theme, saved to cookies by server actions; the page re-renders server-side in the new locale.
"use client";
import { isLocale, LOCALE_NAMES, LOCALES, MACHINE_DRAFTED, useLocale, useT } from "@maple/i18n";
import { Icon, SettingsIcon } from "@maple/ui";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useTransition } from "react";
import { apiCall } from "../api/index.ts";
import { clearRecords } from "../tablet-storage/index.ts";
import { setLocale, setTheme } from "../preference-actions/index.ts";

const item = "flex min-h-10 cursor-pointer items-center gap-2 rounded-sm px-3 text-sm text-ink outline-none data-[highlighted]:bg-sunken data-[state=checked]:font-semibold";

export function PreferencesMenu({ theme }: { readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<void>) => start(async () => { await fn(); router.refresh(); });
  // Sign-out clears the session server-side (SEC-013); a failed call still leaves via the sign-in page.
  const signOut = () => start(async () => { await apiCall("POST", "/v1/auth/sign-out").catch(() => undefined); await clearRecords(); router.replace("/sign-in"); router.refresh(); });

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label={t("shell.preferences")} aria-busy={pending || undefined}
        className="m-press grid size-11 place-items-center rounded-full text-ink-muted transition-colors hover:bg-sunken hover:text-ink">
        <Icon icon={SettingsIcon} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="m-menu z-50 min-w-56 rounded-[20px] border border-line bg-raised p-2 shadow-pop">
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-xs text-ink-subtle">{t("shell.account.language")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={locale} onValueChange={(v) => run(async () => {
            if (!isLocale(v)) return;
            await setLocale(v);
            await apiCall("PUT", "/v1/auth/locale", { locale: v }).catch(() => undefined); // account language for alerts (07 §8)
          })}>
            {LOCALES.map((l) => (
              <DropdownMenu.RadioItem key={l} value={l} className={item} lang={l}>
                {LOCALE_NAMES[l]}{MACHINE_DRAFTED.has(l) ? <span className="ml-auto text-xs text-ink-subtle">β</span> : null}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-xs text-ink-subtle">{t("shell.account.theme")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={theme} onValueChange={(v) => run(() => setTheme(v))}>
            <DropdownMenu.RadioItem value="system" className={item}>{t("shell.account.themeSystem")}</DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="light" className={item}>{t("shell.account.themeLight")}</DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="dark" className={item}>{t("shell.account.themeDark")}</DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={item} onSelect={signOut}>{t("shell.account.signOut")}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
