// Stripe Elements and Connect embedded components drawn in our own tokens (docs/DESIGN.md). Values are
// read from the live CSS variables; the iframes can't load our fonts,
// so they fall back to the system stack.
import type { AppearanceOptions } from "@stripe/connect-js";
import type { Appearance, StripeElementLocale } from "@stripe/stripe-js";
import type { Locale } from "@maple/i18n";

export interface ThemeTokens {
  readonly bg: string; readonly surface: string; readonly ink: string; readonly inkMuted: string; readonly inkSubtle: string;
  readonly line: string; readonly lineStrong: string; readonly field: string; readonly accent: string; readonly onAccent: string; readonly danger: string;
}

const FALLBACK: ThemeTokens = {
  bg: "#f3f3f3", surface: "#ffffff", ink: "#000000", inkMuted: "#4b4b4b", inkSubtle: "#5e5e5e",
  line: "#e8e8e8", lineStrong: "#c4c4c4", field: "#868686", accent: "#000000", onAccent: "#ffffff", danger: "#b5122f",
};

const FONT = "\"Radio Canada Variable\", system-ui, -apple-system, \"Segoe UI\", \"PingFang SC\", \"Noto Sans SC\", sans-serif";

/** Reads the current token values; `read` is injectable for tests. */
export function readThemeTokens(read: (name: string) => string = cssVar): ThemeTokens {
  const v = (name: string, fallback: string) => read(name).trim() || fallback;
  return {
    bg: v("--m-bg", FALLBACK.bg), surface: v("--m-surface", FALLBACK.surface), ink: v("--m-ink", FALLBACK.ink), inkMuted: v("--m-ink-muted", FALLBACK.inkMuted),
    inkSubtle: v("--m-ink-subtle", FALLBACK.inkSubtle), line: v("--m-line", FALLBACK.line), lineStrong: v("--m-line-strong", FALLBACK.lineStrong), field: v("--m-field", FALLBACK.field),
    accent: v("--m-accent", FALLBACK.accent), onAccent: v("--m-on-accent", FALLBACK.onAccent), danger: v("--m-danger", FALLBACK.danger),
  };
}

function cssVar(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

/** Payment Element / Express Checkout Element, drawn like the customer site's own fields (shop-kit/kit.css .fl): the label
 *  inside the field, 12px corners, a hairline in the field colour that turns to ink on hover and doubles on focus. 16px
 *  text: a smaller field makes a phone zoom in. Docs: https://docs.stripe.com/elements/appearance-api */
export function elementsAppearance(t: ThemeTokens): Appearance {
  const hairline = (color: string) => ({ border: `1px solid ${color}`, boxShadow: "none" });
  const doubled = (color: string) => ({ border: `1px solid ${color}`, boxShadow: `inset 0 0 0 1px ${color}`, outline: "none" });
  return {
    theme: "stripe",
    labels: "floating",
    variables: {
      colorPrimary: t.accent, colorBackground: t.surface, colorText: t.ink, colorTextSecondary: t.inkMuted, colorTextPlaceholder: t.inkSubtle, colorDanger: t.danger,
      fontFamily: FONT, fontSizeBase: "16px", borderRadius: "12px", spacingUnit: "4px", gridRowSpacing: "12px", gridColumnSpacing: "12px",
      buttonBorderRadius: "999px",
    },
    rules: {
      ".Input": { ...hairline(t.field), transition: "box-shadow .16s linear, border-color .16s linear" },
      ".Input:hover": hairline(t.ink),
      ".Input:focus": doubled(t.ink),
      ".Input--invalid, .Input--invalid:hover": hairline(t.danger),
      ".Input--invalid:focus": doubled(t.danger),
      ".Label": { color: t.inkMuted, fontWeight: "400" },
      ".Label--resting": { color: t.inkSubtle },
      ".Label--invalid": { color: t.danger },
      ".Error": { fontSize: "13px", fontWeight: "500", marginTop: "6px" },
      ".Tab, .AccordionItem, .Block": { border: `1px solid ${t.line}`, boxShadow: "none" },
      ".Tab:hover": { border: `1px solid ${t.lineStrong}`, color: t.ink },
      ".Tab--selected, .Tab--selected:hover, .Tab--selected:focus": { border: `1px solid ${t.ink}`, boxShadow: `inset 0 0 0 1px ${t.ink}`, backgroundColor: t.surface, color: t.ink },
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
