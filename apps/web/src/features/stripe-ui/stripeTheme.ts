// Stripe Elements and Connect embedded components drawn in our own tokens (docs/DESIGN.md). Values are
// read from the live CSS variables so light and night service both match; the iframes can't load our fonts,
// so they fall back to the system stack.
import type { AppearanceOptions } from "@stripe/connect-js";
import type { Appearance, StripeElementLocale } from "@stripe/stripe-js";
import type { Locale } from "@maple/i18n";

export interface ThemeTokens {
  readonly bg: string; readonly surface: string; readonly ink: string; readonly inkMuted: string; readonly inkSubtle: string;
  readonly line: string; readonly lineStrong: string; readonly accent: string; readonly onAccent: string; readonly danger: string;
  readonly dark: boolean;
}

const FALLBACK: ThemeTokens = {
  bg: "#ffffff", surface: "#ffffff", ink: "#171a17", inkMuted: "#474c47", inkSubtle: "#5f655f",
  line: "#e5e7e4", lineStrong: "#c3c8c2", accent: "#1b5a38", onAccent: "#ffffff", danger: "#ab2e1c", dark: false,
};

const FONT = "\"Radio Canada Variable\", system-ui, -apple-system, \"Segoe UI\", \"PingFang SC\", \"Noto Sans SC\", sans-serif";

/** Reads the current token values; `read` is injectable for tests. */
export function readThemeTokens(read: (name: string) => string = cssVar): ThemeTokens {
  const v = (name: string, fallback: string) => read(name).trim() || fallback;
  const ink = v("--m-ink", FALLBACK.ink);
  return {
    bg: v("--m-bg", FALLBACK.bg), surface: v("--m-surface", FALLBACK.surface), ink, inkMuted: v("--m-ink-muted", FALLBACK.inkMuted),
    inkSubtle: v("--m-ink-subtle", FALLBACK.inkSubtle), line: v("--m-line", FALLBACK.line), lineStrong: v("--m-line-strong", FALLBACK.lineStrong),
    accent: v("--m-accent", FALLBACK.accent), onAccent: v("--m-on-accent", FALLBACK.onAccent), danger: v("--m-danger", FALLBACK.danger),
    dark: ink.toLowerCase() !== FALLBACK.ink,
  };
}

function cssVar(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

/** Payment Element / Express Checkout Element appearance. */
export function elementsAppearance(t: ThemeTokens): Appearance {
  return {
    theme: t.dark ? "night" : "stripe",
    labels: "above",
    variables: {
      colorPrimary: t.accent, colorBackground: t.surface, colorText: t.ink, colorDanger: t.danger,
      fontFamily: FONT, fontSizeBase: "15px", borderRadius: "8px", spacingUnit: "4px",
    },
  };
}

/** Connect embedded components appearance (onboarding, notification banner, payments, payouts, disputes). */
export function connectAppearance(t: ThemeTokens): AppearanceOptions {
  return {
    overlays: "dialog",
    variables: {
      fontFamily: FONT, fontSizeBase: "15px", borderRadius: "8px",
      colorPrimary: t.accent, colorBackground: t.surface, colorText: t.ink, colorSecondaryText: t.inkSubtle,
      colorBorder: t.lineStrong, colorDanger: t.danger, formHighlightColorBorder: t.accent, actionPrimaryColorText: t.ink,
      buttonPrimaryColorBackground: t.accent, buttonPrimaryColorBorder: t.accent, buttonPrimaryColorText: t.onAccent,
    },
  };
}

/** Our locales → the closest Stripe locale (Stripe has no zh-Hans tag; "zh" is Simplified). */
export function stripeLocale(locale: Locale): StripeElementLocale {
  if (locale === "fr-CA") return "fr-CA";
  if (locale === "zh-Hans") return "zh";
  if (locale === "zh-Hant") return "zh-HK";
  return "en-CA";
}
