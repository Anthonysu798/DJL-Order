// Who is signed in, the language, and the way out. The same sign-out sits at the foot of the side list.
"use client";
import { isLocale, LOCALE_NAMES, LOCALES, MACHINE_DRAFTED, useLocale, useT } from "@maple/i18n";
import { AccountIcon, Icon, PasskeyIcon, SignOutIcon } from "@maple/ui";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useTransition } from "react";
import { apiCall } from "../api/index.ts";
import { setLocale } from "../preference-actions/index.ts";
import type { Role } from "./navigation.ts";
import { useSignOut } from "./useSignOut.ts";

const item = "flex min-h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-sm text-ink outline-none data-[highlighted]:bg-sunken data-[state=checked]:font-medium pointer-coarse:min-h-11";

export function AccountMenu({ role }: { readonly role: Role }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const { signOut, leaving } = useSignOut();
  const [pending, start] = useTransition();
  const speak = (next: string) => start(async () => {
    if (!isLocale(next)) return;
    await setLocale(next);
    await apiCall("PUT", "/v1/auth/locale", { locale: next }).catch(() => undefined); // account language for alerts (07 §8)
    router.refresh();
  });
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label={t("staffConsole.account.open")} aria-busy={pending || leaving || undefined}
        className="group grid size-11 shrink-0 place-items-center rounded-full outline-offset-0">
        <span className="grid size-8 place-items-center rounded-full bg-ink text-bg transition-colors duration-100 group-hover:bg-accent-hover"><Icon icon={AccountIcon} size={18} /></span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} collisionPadding={12} className="m-menu z-50 min-w-60 rounded-lg border border-line bg-surface p-1.5 shadow-pop">
          <DropdownMenu.Label className="px-2.5 pt-2 pb-2.5">
            <span className="block text-sm font-medium text-ink">{t(`admin.role.${role}`)}</span>
            <span className="block text-[13px] text-ink-subtle">{t("admin.title")}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-xs text-ink-subtle">{t("shell.account.language")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={locale} onValueChange={speak}>
            {LOCALES.map((l) => (
              <DropdownMenu.RadioItem key={l} value={l} className={item} lang={l}>
                {LOCALE_NAMES[l]}{MACHINE_DRAFTED.has(l) ? <span className="ml-auto text-xs text-ink-subtle">β</span> : null}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={item} onSelect={() => router.push("/admin/access")}><Icon icon={PasskeyIcon} size={16} className="text-ink-subtle" />{t("access.title")}</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={signOut}><Icon icon={SignOutIcon} size={16} className="text-ink-subtle" />{t("shell.account.signOut")}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
