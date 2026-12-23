// Up to 5 cuisine tags as toggle chips (08 §3 step 3). aria-pressed carries state; colour is not the only signal.
"use client";
import { useT } from "@maple/i18n";
import { cx, Icon, TickIcon } from "@maple/ui";
import { CUISINE_TAGS } from "./settingsForm.ts";

export function CuisinePicker({ value, disabled, onChange }: { readonly value: readonly string[]; readonly disabled: boolean; readonly onChange: (v: string[]) => void }) {
  const t = useT();
  const full = value.length >= 5;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-ink">{t("settings.profile.cuisine")} <span className="font-normal text-ink-subtle">· {t("settings.profile.cuisineHint")}</span></legend>
      <div className="flex flex-wrap gap-1.5">
        {CUISINE_TAGS.map((tag) => {
          const on = value.includes(tag);
          return (
            <button key={tag} type="button" aria-pressed={on} disabled={disabled || (!on && full)}
              onClick={() => onChange(on ? value.filter((v) => v !== tag) : [...value, tag])}
              className={cx("inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 rounded-sm border px-3 text-sm transition-colors disabled:opacity-45",
                on ? "border-accent bg-accent font-medium text-on-accent" : "border-line-strong text-ink-muted hover:border-ink-subtle hover:text-ink")}>
              {on ? <Icon icon={TickIcon} size={14} /> : null}{t(`settings.cuisineTag.${tag}`)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
