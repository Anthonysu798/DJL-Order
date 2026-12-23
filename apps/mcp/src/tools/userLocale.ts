// The language for text a person reads (M8, 07 §8): an explicit `locale` argument, else the host's hint
// (`_meta["openai/locale"]`, BCP 47, https://developers.openai.com/apps-sdk/reference), else en-CA. Text written for the
// agent (next_step_hint, fix_hint, narration) stays English; tool descriptions are English too (decision log).
import { DEFAULT_LOCALE, matchLanguageTag, type Locale } from "@maple/i18n/server";
import type { ToolContext } from "./defineTool.ts";

const MAX_TAG = 35;

/** Reads the host's locale hint from a tools/call `_meta`; anything odd is ignored, never an error. */
export function hostLocaleOf(meta: Readonly<Record<string, unknown>> | undefined): Locale | null {
  const raw = meta?.["openai/locale"] ?? meta?.["webplus/i18n"]; // the second is the older ChatGPT spelling
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_TAG) return null;
  return matchLanguageTag(raw);
}

/** The locale the caller asked for, if any: an explicit argument wins over the host's hint. */
export function requestedLocale(ctx: Pick<ToolContext, "locale">, explicit?: Locale): Locale | null {
  return explicit ?? ctx.locale ?? null;
}

export function userLocale(ctx: Pick<ToolContext, "locale">, explicit?: Locale): Locale {
  return requestedLocale(ctx, explicit) ?? DEFAULT_LOCALE;
}
