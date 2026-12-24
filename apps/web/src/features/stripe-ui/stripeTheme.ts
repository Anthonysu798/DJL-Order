// Stripe Elements and Connect embedded components drawn in our own tokens (docs/DESIGN.md). Values are
// read from the live CSS variables so light and night service both match; the iframes can't load our fonts,
// so they fall back to the system stack.
import type { AppearanceOptions } from "@stripe/connect-js";
import type { Appearance, StripeElementLocale } from "@stripe/stripe-js";
import type { Locale } from "@maple/i18n";

export interface ThemeTokens {
  readonly bg: string; readonly surface: string; readonly ink: string; readonly inkMuted: string; readonly inkSubtle: string;
  readonly line: string; readonly lineStrong: string; readonly field: string; readonly accent: string; readonly onAccent: string; readonly danger: string;
  readonly dark: boolean;
}

const FALLBACK: ThemeTokens = {
  bg: "#eff0f3", surface: "#ffffff", ink: "#15161b", inkMuted: "#42454f", inkSubtle: "#595d68",
  line: "#e2e4e9", lineStrong: "#c3c7cf", field: "#858a95", accent: "#b83805", onAccent: "#ffffff", danger: "#b5122f", dark: false,
};

const FONT = "\"Radio Canada Variable\", system-ui, -apple-system, \"Segoe UI\", \"PingFang SC\", \"Noto Sans SC\", sans-serif";

/** Reads the current token values; `read` is injectable for tests. */
export function readThemeTokens(read: (name: string) => string = cssVar): ThemeTokens {
  const v = (name: string, fallback: string) => read(name).trim() || fallback;
  const ink = v("--m-ink", FALLBACK.ink);
  return {
    bg: v("--m-bg", FALLBACK.bg), surface: v("--m-surface", FALLBACK.surface), ink, inkMuted: v("--m-ink-muted", FALLBACK.inkMuted),
    inkSubtle: v("--m-ink-subtle", FALLBACK.inkSubtle), line: v("--m-line", FALLBACK.line), lineStrong: v("--m-line-strong", FALLBACK.lineStrong), field: v("--m-field", FALLBACK.field),
    accent: v("--m-accent", FALLBACK.accent), onAccent: v("--m-on-accent", FALLBACK.onAccent), danger: v("--m-danger", FALLBACK.danger),
    dark: parseInt(ink.slice(1, 3), 16) > 0x7f, // light text means a dark page, whatever the exact ink
  };
}

function cssVar(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

/** Payment Element / Express Checkout Element, drawn like our own fields on a flat page. 16px text: a smaller field makes a
 *  phone zoom in. Docs: https://docs.stripe.com/elements/appearance-api */
export function elementsAppearance(t: ThemeTokens): Appearance {
  return {
    theme: t.dark ? "night" : "stripe",
    labels: "above",
    variables: {
      colorPrimary: t.accent, colorBackground: t.surface, colorText: t.ink, colorTextSecondary: t.inkMuted, colorTextPlaceholder: t.inkSubtle, colorDanger: t.danger,
      fontFamily: FONT, fontSizeBase: "16px", borderRadius: "8px", spacingUnit: "4px", gridRowSpacing: "16px", gridColumnSpacing: "12px",
    },
    rules: {
      ".Input": { border: `1px solid ${t.field}`, boxShadow: "none", padding: "13px 14px" },
      ".Input:focus": { border: `1px solid ${t.ink}`, boxShadow: "none", outline: `1px solid ${t.ink}` },
      ".Input--invalid": { border: `1px solid ${t.danger}`, boxShadow: "none" },
      ".Label": { color: t.ink, fontSize: "14px", fontWeight: "500", marginBottom: "6px" },
      ".Error": { fontSize: "14px" },
      ".Tab, .AccordionItem, .Block": { border: `1px solid ${t.lineStrong}`, boxShadow: "none" },
      ".Tab--selected, .Tab--selected:hover, .Tab--selected:focus": { border: `1px solid ${t.ink}`, boxShadow: `0 0 0 1px ${t.ink}`, backgroundColor: t.surface, color: t.ink },
      ".TabIcon--selected, .TabIcon--selected:hover": { fill: t.ink },
      ".TabLabel--selected": { color: t.ink },
    },
  };
}

/** Connect embedded components appearance (onboarding, notification banner, payments, payouts, disputes). */
export function connectAppearance(t: ThemeTokens): AppearanceOptions {
  return {
    overlays: "dialog",
    variables: {
      fontFamily: FONT, fontSizeBase: "15px", borderRadius: "12px",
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
